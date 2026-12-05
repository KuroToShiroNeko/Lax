import { useMemo, useState } from 'react';
import { ArrowUpDown, Kanban, Table2 } from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import type { NoteRecord } from '../types/lax';
import { formatShortDate } from '../utils/time';

interface DatabaseViewProps {
  onOpenNote: (note: NoteRecord) => void;
}

type SortKey = 'updatedAt' | 'title' | 'status';

export function DatabaseView({ onOpenNote }: DatabaseViewProps) {
  const { activeNotes, activeFolders, updateNote } = useLaxDb();
  const [viewMode, setViewMode] = useState<'table' | 'board'>('table');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('updatedAt');
  const [sortAsc, setSortAsc] = useState(false);
  const [tableLimit, setTableLimit] = useState(50);
  const [boardLimit, setBoardLimit] = useState(30);

  const folderNameById = useMemo(
    () => new Map(activeFolders.map((f) => [f.id, f.name])),
    [activeFolders],
  );

  const statuses = useMemo(() => {
    const set = new Set<string>(['Inbox', 'Active', 'In Progress', 'Done']);
    for (const n of activeNotes) {
      const st = n.properties?.Status;
      if (typeof st === 'string' && st.trim()) set.add(st.trim());
    }
    return Array.from(set);
  }, [activeNotes]);

  const filteredSortedNotes = useMemo(() => {
    const filtered = activeNotes.filter((n) => {
      if (statusFilter === 'ALL') return true;
      const st =
        typeof n.properties?.Status === 'string' && n.properties.Status.trim()
          ? n.properties.Status.trim()
          : 'Unassigned';
      return st === statusFilter;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'title') {
        cmp = a.title.localeCompare(b.title);
      } else if (sortBy === 'status') {
        const sA = String(a.properties?.Status ?? '');
        const sB = String(b.properties?.Status ?? '');
        cmp = sA.localeCompare(sB);
      } else {
        cmp = a.updatedAt.localeCompare(b.updatedAt);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [activeNotes, statusFilter, sortBy, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) setSortAsc((v) => !v);
    else {
      setSortBy(key);
      setSortAsc(key === 'title');
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden px-6 pt-4">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Properties DB</h1>
          <p className="text-[11px] text-zinc-500">
            Query, sort & group notes by frontmatter metadata
          </p>
        </div>

        <div className="flex items-center gap-1.5 glass-pill rounded-full p-1">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            aria-label="Table view"
            className={`px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 ${
              viewMode === 'table'
                ? 'bg-white text-black font-semibold'
                : 'text-zinc-300'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('board')}
            aria-label="Board view"
            className={`px-3 py-1.5 rounded-full text-xs flex items-center gap-1.5 ${
              viewMode === 'board'
                ? 'bg-white text-black font-semibold'
                : 'text-zinc-300'
            }`}
          >
            <Kanban className="w-3.5 h-3.5" />
            Board
          </button>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex gap-2 overflow-x-auto hide-scrollbar mb-4 shrink-0">
        {['ALL', ...statuses, 'Unassigned'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] border ${
              statusFilter === st
                ? 'nav-pill-orange text-black font-semibold border-transparent'
                : 'glass-pill text-zinc-300'
            }`}
          >
            {st === 'ALL' ? 'All Notes' : st}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto hide-scrollbar pb-32">
        {activeNotes.length === 0 ? (
          <div className="glass-pill rounded-[24px] p-8 text-center">
            <p className="text-sm font-medium text-white mb-1">No notes yet</p>
            <p className="text-xs text-zinc-500">
              Notes and their typed properties (Status, Date, URL, Tags) appear
              here automatically.
            </p>
          </div>
        ) : viewMode === 'table' ? (
          <div className="rounded-2xl border border-white/10 overflow-x-auto bg-white/[0.02]">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-white/5 text-zinc-400">
                  <th className="p-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('title')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-white"
                    >
                      Title <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="p-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-white"
                    >
                      Status <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="p-3 font-semibold">Folder</th>
                  <th className="p-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('updatedAt')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-white"
                    >
                      Updated <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredSortedNotes.slice(0, tableLimit).map((note) => {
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
                          onChange={(e) =>
                            updateNote(note.id, {
                              properties: {
                                ...(note.properties ?? {}),
                                Status: e.target.value,
                              },
                              propertyTypes: {
                                ...(note.propertyTypes ?? {}),
                                Status: 'select',
                              },
                            })
                          }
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
                        {(note.folderId && folderNameById.get(note.folderId)) ||
                          '—'}
                      </td>
                      <td className="p-3 text-zinc-500">
                        {formatShortDate(note.updatedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredSortedNotes.length > tableLimit && (
              <div className="p-3 flex justify-center border-t border-white/5">
                <button
                  type="button"
                  onClick={() => setTableLimit((n) => n + 50)}
                  className="px-4 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white"
                >
                  Show more ({filteredSortedNotes.length - tableLimit} remaining)
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto hide-scrollbar pb-2">
            {[...statuses, 'Unassigned'].map((col) => {
              const colNotes = activeNotes.filter((n) => {
                const st =
                  typeof n.properties?.Status === 'string' &&
                  n.properties.Status.trim()
                    ? n.properties.Status.trim()
                    : 'Unassigned';
                return st === col;
              });
              return (
                <div
                  key={col}
                  className="w-[240px] shrink-0 glass-folder rounded-[24px] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-semibold text-white">
                      {col}
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      {colNotes.length}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {colNotes.slice(0, boardLimit).map((note) => (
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
                          onChange={(e) =>
                            updateNote(note.id, {
                              properties: {
                                ...(note.properties ?? {}),
                                Status: e.target.value,
                              },
                            })
                          }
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
                    {colNotes.length > boardLimit && (
                      <button
                        type="button"
                        onClick={() => setBoardLimit((n) => n + 30)}
                        className="w-full py-1.5 glass-pill rounded-xl text-[10px] text-zinc-300 hover:text-white"
                      >
                        Show more ({colNotes.length - boardLimit})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
