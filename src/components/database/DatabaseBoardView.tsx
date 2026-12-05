import { useMemo, useState } from 'react';
import type { NoteRecord } from '../../types/lax';

const COLUMN_PAGE_SIZE = 30;

interface DatabaseBoardViewProps {
  notes: NoteRecord[];
  statuses: string[];
  onOpenNote: (note: NoteRecord) => void;
  onUpdateStatus: (note: NoteRecord, nextStatus: string) => void;
}

export function DatabaseBoardView({
  notes,
  statuses,
  onOpenNote,
  onUpdateStatus,
}: DatabaseBoardViewProps) {
  const [columnLimits, setColumnLimits] = useState<Record<string, number>>({});

  // Single O(N) grouping pass instead of re-filtering all notes per column on every render
  const notesByColumn = useMemo(() => {
    const grouped = new Map<string, NoteRecord[]>();
    const columns = [...statuses, 'Unassigned'];
    for (const col of columns) {
      grouped.set(col, []);
    }

    for (const note of notes) {
      const raw = note.properties?.Status;
      const col =
        typeof raw === 'string' && raw.trim() ? raw.trim() : 'Unassigned';
      const bucket = grouped.get(col);
      if (bucket) {
        bucket.push(note);
      } else {
        grouped.set(col, [note]);
      }
    }
    return grouped;
  }, [notes, statuses]);

  const columns = [...statuses, 'Unassigned'];

  return (
    <div className="flex gap-3 overflow-x-auto hide-scrollbar pb-2">
      {columns.map((col) => {
        const colNotes = notesByColumn.get(col) ?? [];
        const limit = columnLimits[col] ?? COLUMN_PAGE_SIZE;
        return (
          <div
            key={col}
            className="w-[240px] shrink-0 glass-folder rounded-[24px] p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-white">{col}</span>
              <span className="text-[10px] text-zinc-500">
                {colNotes.length}
              </span>
            </div>
            <div className="space-y-2">
              {colNotes.slice(0, limit).map((note) => (
                <div
                  key={note.id}
                  className="glass-pill rounded-2xl p-3 space-y-2"
                >
                  <button
                    type="button"
                    onClick={() => onOpenNote(note)}
                    className="text-xs font-medium text-white text-left block w-full truncate hover:underline"
                  >
                    {note.title}
                  </button>
                  <select
                    aria-label={`Move ${note.title}`}
                    value={col === 'Unassigned' ? '' : col}
                    onChange={(e) => onUpdateStatus(note, e.target.value)}
                    className="w-full bg-zinc-950 rounded-xl px-2 py-1 text-[10px] text-zinc-400 border border-white/10"
                  >
                    <option value="">Unassigned</option>
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              {colNotes.length > limit && (
                <button
                  type="button"
                  onClick={() =>
                    setColumnLimits((prev) => ({
                      ...prev,
                      [col]: limit + COLUMN_PAGE_SIZE,
                    }))
                  }
                  className="w-full py-1.5 glass-pill rounded-xl text-[10px] text-zinc-300 hover:text-white"
                >
                  Show more ({colNotes.length - limit})
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
