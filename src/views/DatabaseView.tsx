import { useMemo, useState } from 'react';
import { Kanban, Table2 } from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import { DatabaseBoardView } from '../components/database/DatabaseBoardView';
import {
  DatabaseTableView,
  type SortKey,
} from '../components/database/DatabaseTableView';
import type { NoteRecord } from '../types/lax';

interface DatabaseViewProps {
  onOpenNote: (note: NoteRecord) => void;
}

export function DatabaseView({ onOpenNote }: DatabaseViewProps) {
  const { activeNotes, activeFolders, updateNote } = useLaxDb();
  const [viewMode, setViewMode] = useState<'table' | 'board'>('table');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('updatedAt');
  const [sortAsc, setSortAsc] = useState(false);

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

  const handleUpdateStatus = (note: NoteRecord, nextStatus: string) => {
    updateNote(note.id, {
      properties: { ...(note.properties ?? {}), Status: nextStatus },
      propertyTypes: { ...(note.propertyTypes ?? {}), Status: 'select' },
    });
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
          <DatabaseTableView
            notes={filteredSortedNotes}
            statuses={statuses}
            folderNameById={folderNameById}
            sortBy={sortBy}
            onToggleSort={toggleSort}
            onOpenNote={onOpenNote}
            onUpdateStatus={handleUpdateStatus}
          />
        ) : (
          <DatabaseBoardView
            notes={activeNotes}
            statuses={statuses}
            onOpenNote={onOpenNote}
            onUpdateStatus={handleUpdateStatus}
          />
        )}
      </div>
    </div>
  );
}
