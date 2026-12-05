import { useMemo } from 'react';
import { X } from 'lucide-react';
import type { NoteRecord } from '../../types/lax';
import { extractWikilinks, getAllNoteTags } from '../../markdown/parsers';

interface KnowledgeGraphModalProps {
  open: boolean;
  notes: NoteRecord[];
  onClose: () => void;
  onSelectNote: (note: NoteRecord) => void;
}

export function KnowledgeGraphModal({
  open,
  notes,
  onClose,
  onSelectNote,
}: KnowledgeGraphModalProps) {
  const graph = useMemo(() => {
    const active = notes.filter((n) => !n.deletedAt);
    const width = 360;
    const height = 360;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(130, Math.max(60, active.length * 16));

    const noteNodes = active.map((note, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, active.length);
      return {
        id: note.id,
        label: note.title,
        x: cx + (active.length === 1 ? 0 : radius * Math.cos(angle)),
        y: cy + (active.length === 1 ? 0 : radius * Math.sin(angle)),
        note,
      };
    });

    const byTitle = new Map(
      noteNodes.map((n) => [n.label.trim().toLowerCase(), n]),
    );
    const byId = new Map(noteNodes.map((n) => [n.id, n]));

    const edges: Array<{ x1: number; y1: number; x2: number; y2: number; kind: 'link' | 'tag' }> =
      [];

    for (const src of noteNodes) {
      for (const link of extractWikilinks(src.note.content)) {
        const target =
          byTitle.get(link.target.toLowerCase()) ?? byId.get(link.target);
        if (target && target.id !== src.id) {
          edges.push({
            x1: src.x,
            y1: src.y,
            x2: target.x,
            y2: target.y,
            kind: 'link',
          });
        }
      }
    }

    // Shared tag subtle connections
    for (let i = 0; i < noteNodes.length; i += 1) {
      const tagsA = new Set(getAllNoteTags(noteNodes[i].note));
      if (tagsA.size === 0) continue;
      for (let j = i + 1; j < noteNodes.length; j += 1) {
        const tagsB = getAllNoteTags(noteNodes[j].note);
        if (tagsB.some((t) => tagsA.has(t))) {
          edges.push({
            x1: noteNodes[i].x,
            y1: noteNodes[i].y,
            x2: noteNodes[j].x,
            y2: noteNodes[j].y,
            kind: 'tag',
          });
        }
      }
    }

    return { width, height, noteNodes, edges };
  }, [notes]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Knowledge Graph"
      className="absolute inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col safe-pt"
    >
      <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-white/10">
        <div>
          <h2 className="text-base font-semibold text-white">Knowledge Graph</h2>
          <p className="text-[11px] text-zinc-500">
            {graph.noteNodes.length} notes · {graph.edges.filter((e) => e.kind === 'link').length} links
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

      <div className="flex-1 flex flex-col items-center justify-center p-4 overflow-hidden">
        {graph.noteNodes.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Create notes and link them with [[Note Title]] to see your graph.
          </p>
        ) : (
          <svg
            viewBox={`0 0 ${graph.width} ${graph.height}`}
            className="w-full max-w-[380px] h-auto"
          >
            {graph.edges.map((edge, idx) => (
              <line
                key={idx}
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                stroke={edge.kind === 'link' ? '#A78BFA' : 'rgba(255,255,255,0.12)'}
                strokeWidth={edge.kind === 'link' ? 1.5 : 1}
                strokeDasharray={edge.kind === 'tag' ? '3 3' : undefined}
              />
            ))}
            {graph.noteNodes.map((node) => (
              <g
                key={node.id}
                onClick={() => {
                  onClose();
                  onSelectNote(node.note);
                }}
                className="cursor-pointer"
              >
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={10}
                  fill="#FF8C69"
                  stroke="#FFFFFF"
                  strokeOpacity={0.35}
                  strokeWidth={1.5}
                />
                <text
                  x={node.x}
                  y={node.y + 20}
                  textAnchor="middle"
                  fill="#E4E4E7"
                  fontSize="9"
                >
                  {node.label.slice(0, 16)}
                </text>
              </g>
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}
