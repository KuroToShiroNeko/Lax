import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  Compass,
  Download,
  FilePlus,
  FileText,
  HelpCircle,
  Network,
  Search,
  Settings,
  Sparkles,
  SunMoon,
  Table2,
  X,
  Zap,
} from 'lucide-react';
import type { NoteRecord } from '../../types/lax';
import { searchNotes } from '../../search/searchEngine';
import { useLaxDb } from '../../context/LaxDbContext';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';

export interface PaletteCommand {
  id: string;
  label: string;
  shortcut?: string;
  icon: typeof Zap;
  action: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onSelectNote: (note: NoteRecord) => void;
  onCreateNote: () => void;
  onOpenDailyNote: () => void;
  onOpenQuickCapture: () => void;
  onOpenTasks: () => void;
  onOpenDatabase: () => void;
  onOpenGraph: () => void;
  onOpenAi: () => void;
  onOpenDiscover: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onCycleTheme: () => void;
  onExportZip: () => void;
}

export function CommandPaletteModal({
  open,
  onClose,
  onSelectNote,
  onCreateNote,
  onOpenDailyNote,
  onOpenQuickCapture,
  onOpenTasks,
  onOpenDatabase,
  onOpenGraph,
  onOpenAi,
  onOpenDiscover,
  onOpenSettings,
  onOpenShortcuts,
  onCycleTheme,
  onExportZip,
}: CommandPaletteModalProps) {
  const { activeNotes, activeFolders, attachments, vaultIndex } = useLaxDb();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalAccessibility(open, dialogRef);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 20);
  }, [open]);

  const commands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: 'new-note',
        label: 'New Note',
        icon: FilePlus,
        action: onCreateNote,
      },
      {
        id: 'quick-capture',
        label: 'Quick Capture',
        shortcut: 'Ctrl+Shift+N',
        icon: Zap,
        action: onOpenQuickCapture,
      },
      {
        id: 'daily-note',
        label: "Open Today's Daily Note",
        icon: Calendar,
        action: onOpenDailyNote,
      },
      {
        id: 'tasks',
        label: 'View Unified Tasks',
        icon: CheckSquare,
        action: onOpenTasks,
      },
      {
        id: 'database',
        label: 'Open Properties Table & Board',
        icon: Table2,
        action: onOpenDatabase,
      },
      {
        id: 'graph',
        label: 'Open Knowledge Graph',
        icon: Network,
        action: onOpenGraph,
      },
      {
        id: 'ai',
        label: 'Open Lax AI Studio',
        icon: Sparkles,
        action: onOpenAi,
      },
      {
        id: 'discover',
        label: 'Search & Tag Explorer',
        icon: Compass,
        action: onOpenDiscover,
      },
      {
        id: 'theme',
        label: 'Cycle Theme (Dark / Light / System)',
        icon: SunMoon,
        action: onCycleTheme,
      },
      {
        id: 'export-zip',
        label: 'Export Markdown Workspace (.zip)',
        icon: Download,
        action: onExportZip,
      },
      {
        id: 'settings',
        label: 'Settings & Vault Security',
        icon: Settings,
        action: onOpenSettings,
      },
      {
        id: 'shortcuts',
        label: 'Keyboard Shortcuts Cheat Sheet',
        shortcut: '?',
        icon: HelpCircle,
        action: onOpenShortcuts,
      },
    ],
    [
      onCreateNote,
      onOpenQuickCapture,
      onOpenDailyNote,
      onOpenTasks,
      onOpenDatabase,
      onOpenGraph,
      onOpenAi,
      onOpenDiscover,
      onCycleTheme,
      onExportZip,
      onOpenSettings,
      onOpenShortcuts,
    ],
  );

  const matchingCommands = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(q));
  }, [commands, query]);

  const matchingNotes = useMemo(() => {
    if (!query.trim()) return activeNotes.slice(0, 6);
    return searchNotes({
      notes: activeNotes,
      folders: activeFolders,
      attachments,
      rawQuery: query,
      index: vaultIndex,
    })
      .slice(0, 8)
      .map((h) => h.note);
  }, [activeNotes, activeFolders, attachments, query, vaultIndex]);

  const totalItems = matchingNotes.length + matchingCommands.length;

  if (!open) return null;

  const triggerIndex = (idx: number) => {
    if (idx < matchingNotes.length) {
      onSelectNote(matchingNotes[idx]);
      onClose();
      return;
    }
    const cmd = matchingCommands[idx - matchingNotes.length];
    if (cmd) {
      onClose();
      cmd.action();
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      className="absolute inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-start justify-center p-4 pt-12"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full glass-folder bg-zinc-950/95 rounded-[28px] border border-white/15 overflow-hidden shadow-2xl flex flex-col max-h-[80vh]"
      >
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-white/10">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && totalItems > 0) {
                e.preventDefault();
                setActiveIndex((i) => (i + 1) % totalItems);
              } else if (e.key === 'ArrowUp' && totalItems > 0) {
                e.preventDefault();
                setActiveIndex((i) => (i - 1 + totalItems) % totalItems);
              } else if (e.key === 'Enter' && totalItems > 0) {
                e.preventDefault();
                triggerIndex(activeIndex);
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="Jump to note, tag:#work, is:task, or command..."
            className="flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-zinc-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto hide-scrollbar p-2 space-y-3">
          {matchingNotes.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Notes
              </p>
              {matchingNotes.map((note, idx) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => triggerIndex(idx)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs ${
                    activeIndex === idx
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-[#FF8C69] shrink-0" />
                  <span className="truncate flex-1">{note.title}</span>
                  {note.category && (
                    <span className="text-[10px] text-zinc-500">
                      {note.category}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {matchingCommands.length > 0 && (
            <div>
              <p className="px-3 py-1 text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Commands
              </p>
              {matchingCommands.map((cmd, idx) => {
                const combinedIdx = matchingNotes.length + idx;
                const Icon = cmd.icon;
                return (
                  <button
                    key={cmd.id}
                    type="button"
                    onClick={() => triggerIndex(combinedIdx)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs ${
                      activeIndex === combinedIdx
                        ? 'bg-white/15 text-white'
                        : 'text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-3.5 h-3.5 text-[#A78BFA]" />
                      {cmd.label}
                    </span>
                    {cmd.shortcut && (
                      <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-400">
                        {cmd.shortcut}
                      </kbd>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {totalItems === 0 && (
            <p className="text-center text-xs text-zinc-500 py-6">
              No matching notes or commands.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
