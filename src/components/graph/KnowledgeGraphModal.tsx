import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import type { NoteRecord } from '../../types/lax';
import { extractWikilinks, getAllNoteTags } from '../../markdown/parsers';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';

interface KnowledgeGraphModalProps {
  open: boolean;
  notes: NoteRecord[];
  onClose: () => void;
  onSelectNote: (note: NoteRecord) => void;
}

interface GraphNode {
  id: string;
  label: string;
  kind: 'note' | 'tag';
  x: number;
  y: number;
  degree: number;
  note?: NoteRecord;
}

interface GraphEdge {
  sourceIdx: number;
  targetIdx: number;
  kind: 'link' | 'tag';
}

const MAX_RENDERED_NOTES = 180;

export function KnowledgeGraphModal({
  open,
  notes,
  onClose,
  onSelectNote,
}: KnowledgeGraphModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalAccessibility(open, dialogRef);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showTagHubs, setShowTagHubs] = useState(true);
  const [isLightTheme, setIsLightTheme] = useState(
    () =>
      typeof document !== 'undefined' &&
      document.documentElement.dataset.theme === 'light',
  );
  const dragRef = useRef<{ active: boolean; x: number; y: number; moved: boolean }>({
    active: false,
    x: 0,
    y: 0,
    moved: false,
  });

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const syncTheme = () =>
      setIsLightTheme(document.documentElement.dataset.theme === 'light');
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, [open]);

  /**
   * Builds an O(N * T) bipartite graph (wikilinks + optional tag hubs) capped to
   * MAX_RENDERED_NOTES so 10,000-note vaults never run O(N^2) loops or stall SVG DOM.
   */
  const graph = useMemo(() => {
    const allActive = notes.filter((n) => !n.deletedAt);
    const active =
      allActive.length <= MAX_RENDERED_NOTES
        ? allActive
        : [...allActive]
            .sort((a, b) => {
              const aLinks = a.content.includes('[[') ? 1 : 0;
              const bLinks = b.content.includes('[[') ? 1 : 0;
              if (aLinks !== bLinks) return bLinks - aLinks;
              if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
              return b.updatedAt.localeCompare(a.updatedAt);
            })
            .slice(0, MAX_RENDERED_NOTES);
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];
    const noteIdxById = new Map<string, number>();
    const noteIdxByTitle = new Map<string, number>();

    const cx = 190;
    const cy = 200;
    const noteRadius = Math.min(140, Math.max(60, active.length * 14));

    active.forEach((note, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, active.length);
      const nodeIdx = nodes.length;
      nodes.push({
        id: note.id,
        label: note.title,
        kind: 'note',
        x: cx + (active.length === 1 ? 0 : noteRadius * Math.cos(angle)),
        y: cy + (active.length === 1 ? 0 : noteRadius * Math.sin(angle)),
        degree: 0,
        note,
      });
      noteIdxById.set(note.id, nodeIdx);
      noteIdxByTitle.set(note.title.trim().toLowerCase(), nodeIdx);
    });

    // O(N * L) wikilink edges
    for (let i = 0; i < active.length; i += 1) {
      const srcIdx = noteIdxById.get(active[i].id)!;
      for (const link of extractWikilinks(active[i].content)) {
        const targetIdx =
          noteIdxByTitle.get(link.target.toLowerCase()) ??
          noteIdxById.get(link.target);
        if (targetIdx !== undefined && targetIdx !== srcIdx) {
          edges.push({ sourceIdx: srcIdx, targetIdx, kind: 'link' });
          nodes[srcIdx].degree += 1;
          nodes[targetIdx].degree += 1;
        }
      }
    }

    // O(N * T) bipartite tag-hub edges (eliminates O(N^2) pairwise note checks)
    if (showTagHubs) {
      const tagMap = new Map<string, number[]>();
      for (const note of active) {
        const nIdx = noteIdxById.get(note.id)!;
        for (const tag of getAllNoteTags(note)) {
          const list = tagMap.get(tag) ?? [];
          list.push(nIdx);
          tagMap.set(tag, list);
        }
      }

      const multiNoteTags = Array.from(tagMap.entries())
        .filter(([, ids]) => ids.length >= 2)
        .slice(0, 40);

      const hubRadius = Math.max(36, noteRadius * 0.45);
      multiNoteTags.forEach(([tag, noteIdxs], tIdx) => {
        const angle =
          (2 * Math.PI * tIdx) / Math.max(1, multiNoteTags.length);
        const hubIdx = nodes.length;
        nodes.push({
          id: `tag:${tag}`,
          label: `#${tag}`,
          kind: 'tag',
          x: cx + hubRadius * Math.cos(angle),
          y: cy + hubRadius * Math.sin(angle),
          degree: noteIdxs.length,
        });
        for (const nIdx of noteIdxs) {
          edges.push({ sourceIdx: nIdx, targetIdx: hubIdx, kind: 'tag' });
          nodes[nIdx].degree += 1;
        }
      });
    }

    return {
      nodes,
      edges,
      totalNotes: allActive.length,
    };
  }, [notes, showTagHubs]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = 380;
    const height = 400;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2 + pan.x, height / 2 + pan.y);
    ctx.scale(zoom, zoom);
    ctx.translate(-190, -200);

    for (const edge of graph.edges) {
      const a = graph.nodes[edge.sourceIdx];
      const b = graph.nodes[edge.targetIdx];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle =
        edge.kind === 'link'
          ? isLightTheme
            ? 'rgba(109, 40, 217, 0.8)'
            : 'rgba(167, 139, 250, 0.75)'
          : isLightTheme
            ? 'rgba(24, 24, 27, 0.22)'
            : 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = edge.kind === 'link' ? 1.5 : 0.8;
      ctx.stroke();
    }

    ctx.font = '10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';

    for (const node of graph.nodes) {
      const r =
        node.kind === 'tag' ? 6 : Math.min(12, 6 + Math.sqrt(node.degree) * 2);
      ctx.beginPath();
      ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
      ctx.fillStyle = node.kind === 'tag' ? '#A78BFA' : '#FF8C69';
      ctx.fill();
      ctx.strokeStyle = isLightTheme
        ? 'rgba(24, 24, 27, 0.28)'
        : 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle =
        node.kind === 'tag'
          ? isLightTheme
            ? '#6D28D9'
            : '#C4B5FD'
          : isLightTheme
            ? '#18181B'
            : '#E4E4E7';
      ctx.fillText(node.label.slice(0, 16), node.x, node.y + r + 11);
    }

    ctx.restore();
  }, [open, graph, zoom, pan, isLightTheme]);

  if (!open) return null;

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current.moved) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * 380;
    const sy = ((e.clientY - rect.top) / rect.height) * 400;

    const worldX = (sx - (190 + pan.x)) / zoom + 190;
    const worldY = (sy - (200 + pan.y)) / zoom + 200;

    for (const node of graph.nodes) {
      if (node.kind !== 'note' || !node.note) continue;
      const dist = Math.hypot(node.x - worldX, node.y - worldY);
      if (dist <= 16) {
        onClose();
        onSelectNote(node.note);
        return;
      }
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Knowledge Graph"
      className="absolute inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col safe-pt"
    >
      <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-white/10">
        <div>
          <h2 className="text-base font-semibold text-white">Knowledge Graph</h2>
          <p className="text-[11px] text-zinc-500">
            {graph.nodes.filter((n) => n.kind === 'note').length}
            {graph.totalNotes > MAX_RENDERED_NOTES
              ? ` of ${graph.totalNotes}`
              : ''}{' '}
            notes · {graph.edges.filter((e) => e.kind === 'link').length} links
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close knowledge graph"
          className="w-11 h-11 glass-pill rounded-full flex items-center justify-center"
        >
          <X className="w-5 h-5 text-white" />
        </button>
      </div>

      <div className="flex items-center justify-between px-6 py-2.5 border-b border-white/5 text-xs">
        <button
          type="button"
          onClick={() => setShowTagHubs((v) => !v)}
          className={`px-3 py-1 rounded-full border text-[11px] ${
            showTagHubs
              ? 'nav-pill-purple text-white border-transparent'
              : 'glass-pill text-zinc-300'
          }`}
        >
          {showTagHubs ? 'Tag Hubs: On' : 'Tag Hubs: Off'}
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.4, z - 0.2))}
            aria-label="Zoom out"
            className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-white"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, z + 0.2))}
            aria-label="Zoom in"
            className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-white"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-4 overflow-hidden">
        {graph.nodes.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Create notes and link them with [[Note Title]] to see your graph.
          </p>
        ) : (
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            onPointerDown={(e) => {
              dragRef.current = {
                active: true,
                x: e.clientX,
                y: e.clientY,
                moved: false,
              };
            }}
            onPointerMove={(e) => {
              if (!dragRef.current.active) return;
              const dx = e.clientX - dragRef.current.x;
              const dy = e.clientY - dragRef.current.y;
              if (Math.hypot(dx, dy) > 3) dragRef.current.moved = true;
              dragRef.current.x = e.clientX;
              dragRef.current.y = e.clientY;
              setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
            }}
            onPointerUp={() => {
              dragRef.current.active = false;
            }}
            className="w-full max-w-[380px] h-[400px] touch-none cursor-grab active:cursor-grabbing"
          />
        )}
      </div>
    </div>
  );
}
