import { useState } from 'react';
import { ArrowUpDown } from 'lucide-react';
import type { NoteRecord } from '../../types/lax';
import { formatShortDate } from '../../utils/time';

export type SortKey = 'updatedAt' | 'title' | 'status';

interface DatabaseTableViewProps {
  notes: NoteRecord[];
  statuses: string[];
  folderNameById: Map<string, string>;
  sortBy: SortKey;
  onToggleSort: (key: SortKey) => void;
  onOpenNote: (note: NoteRecord) => void;
  onUpdateStatus: (note: NoteRecord, nextStatus: string) => void;
}

export function DatabaseTableView({
  notes,
  statuses,
  folderNameById,
  onToggleSort,
  onOpenNote,
  onUpdateStatus,
}: DatabaseTableViewProps) {
  const [limit, setLimit] = useState(50);

  return (
    <div className="rounded-2xl border border-white/10 overflow-x-auto bg-white/[0.02]">
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="border-b border-white/10 bg-white/5 text-zinc-400">
            <th className="p-3">
              <button
                type="button"
                onClick={() => onToggleSort('title')}
                className="inline-flex items-center gap-1 font-semibold hover:text-white"
              >
                Title <ArrowUpDown className="w-3 h-3" />
              </button>
            </th>
            <th className="p-3">
              <button
                type="button"
                onClick={() => onToggleSort('status')}
                className="inline-flex items-center gap-1 font-semibold hover:text-white"
              >
                Status <ArrowUpDown className="w-3 h-3" />
              </button>
            </th>
            <th className="p-3 font-semibold">Folder</th>
            <th className="p-3">
              <button
                type="button"
                onClick={() => onToggleSort('updatedAt')}
                className="inline-flex items-center gap-1 font-semibold hover:text-white"
              >
                Updated <ArrowUpDown className="w-3 h-3" />
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {notes.slice(0, limit).map((note) => {
            const statusVal =
              typeof note.properties?.Status === 'string'
                ? note.properties.Status
                : '';
            return (
              <tr
                key={note.id}
                className="border-b border-white/5 last:border-none hover:bg-white/5"
              >
                <td className="p-3">
                  <button
                    type="button"
                    onClick={() => onOpenNote(note)}
                    className="text-white font-medium hover:underline text-left max-w-[140px] truncate block"
                  >
                    {note.title}
                  </button>
                </td>
                <td className="p-3">
                  <select
                    aria-label={`Status for ${note.title}`}
                    value={statusVal}
                    onChange={(e) => onUpdateStatus(note, e.target.value)}
                    className="glass-pill rounded-full px-2.5 py-1 text-[11px] text-zinc-200 bg-zinc-950 focus:outline-none"
                  >
                    <option value="">Unassigned</option>
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-3 text-zinc-400">
                  {(note.folderId && folderNameById.get(note.folderId)) || '—'}
                </td>
                <td className="p-3 text-zinc-500">
                  {formatShortDate(note.updatedAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {notes.length > limit && (
        <div className="p-3 flex justify-center border-t border-white/5">
          <button
            type="button"
            onClick={() => setLimit((n) => n + 50)}
            className="px-4 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white"
          >
            Show more ({notes.length - limit} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
