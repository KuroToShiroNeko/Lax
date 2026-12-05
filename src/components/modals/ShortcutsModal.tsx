import { useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Cmd / Ctrl + K', action: 'Open Command Palette (Search & Actions)' },
  { keys: 'Cmd / Ctrl + Shift + N', action: 'Open Quick Capture Modal' },
  { keys: 'Cmd / Ctrl + D', action: "Open Today's Daily Note" },
  { keys: '?', action: 'Show Keyboard Shortcuts Cheat Sheet' },
  { keys: '/', action: 'Open Slash Command Menu in Editor' },
  { keys: '[[', action: 'Insert or Create [[Wikilink]]' },
  { keys: '#', action: 'Insert Nested Tag (#work/project)' },
  { keys: 'Cmd / Ctrl + Z', action: 'Undo Edit' },
  { keys: 'Cmd / Ctrl + Shift + Z', action: 'Redo Edit' },
  { keys: 'Esc', action: 'Close Active Modal / Exit Focus Mode' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalAccessibility(open, dialogRef);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      className="absolute inset-0 z-50 bg-black/90 backdrop-blur-xl flex items-center justify-center p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full glass-folder bg-zinc-950/95 rounded-[28px] p-5 border border-white/15 space-y-4 max-h-[80vh] overflow-y-auto hide-scrollbar"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#A78BFA]" />
            <h2 className="text-sm font-semibold text-white">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="w-9 h-9 glass-pill rounded-full flex items-center justify-center"
          >
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        <div className="space-y-2">
          {SHORTCUTS.map((item) => (
            <div
              key={item.keys}
              className="flex items-center justify-between gap-3 glass-pill rounded-2xl px-3.5 py-2.5 text-xs"
            >
              <span className="text-zinc-300">{item.action}</span>
              <kbd className="shrink-0 px-2 py-1 rounded-lg bg-white/10 text-[10px] font-mono text-white">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
