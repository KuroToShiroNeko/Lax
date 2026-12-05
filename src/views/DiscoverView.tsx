import { useMemo, useState } from 'react';
import { Pin, Search } from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import { NoteCard } from '../components/home/NoteCard';
import type { NoteRecord } from '../types/lax';

interface DiscoverViewProps {
  onOpenNote: (note: NoteRecord) => void;
}

export function DiscoverView({ onOpenNote }: DiscoverViewProps) {
  const { db, queryNotes } = useLaxDb();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [pinnedOnly, setPinnedOnly] = useState(false);

  const categories = useMemo(() => {
    const unique = new Set<string>();
    db.notes.forEach((n) => {
      if (n.category.trim()) unique.add(n.category.trim());
    });
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [db.notes]);

  const filteredNotes = queryNotes({
    search,
    category: selectedCategory || undefined,
    pinnedOnly,
  });

  const folderNameById = (folderId: string | null) =>
    folderId ? db.folders.find((f) => f.id === folderId)?.name ?? null : null;

  return (
    <div className="flex-1 flex flex-col overflow-hidden px-7 pt-4">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-white">Library Explorer</h1>
        <p className="text-[11px] text-zinc-500">
          Filter across your local notes, tags, and pinned items
        </p>
      </div>

      <div className="relative mb-4">
        <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search your local library..."
          className="w-full glass-pill rounded-full pl-11 pr-4 py-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
        />
      </div>

      <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar mb-5 shrink-0">
        <button
          type="button"
          onClick={() => setPinnedOnly((p) => !p)}
          className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs border transition-colors ${
            pinnedOnly
              ? 'nav-pill-orange text-black font-semibold border-transparent'
              : 'glass-pill text-zinc-300'
          }`}
        >
          <Pin className="w-3.5 h-3.5" />
          Pinned
        </button>

        <button
          type="button"
          onClick={() => setSelectedCategory('')}
          className={`shrink-0 px-3.5 py-2 rounded-full text-xs border transition-colors ${
            selectedCategory === ''
              ? 'bg-white text-black font-semibold border-transparent'
              : 'glass-pill text-zinc-300'
          }`}
        >
          All
        </button>

        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() =>
              setSelectedCategory((cur) => (cur === cat ? '' : cat))
            }
            className={`shrink-0 px-3.5 py-2 rounded-full text-xs border transition-colors ${
              selectedCategory === cat
                ? 'bg-white text-black font-semibold border-transparent'
                : 'glass-pill text-zinc-300'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto hide-scrollbar pb-32 space-y-4">
        {filteredNotes.length === 0 ? (
          <div className="glass-pill rounded-[24px] p-8 text-center">
            <p className="text-sm font-medium text-white mb-1">
              {db.notes.length === 0
                ? 'Your library is empty'
                : 'No notes match your filters'}
            </p>
            <p className="text-xs text-zinc-500">
              {db.notes.length === 0
                ? 'Notes and tags you create will appear here automatically.'
                : 'Clear search or tag filters to see all saved notes.'}
            </p>
          </div>
        ) : (
          filteredNotes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              folderName={folderNameById(note.folderId)}
              onOpen={onOpenNote}
            />
          ))
        )}
      </div>
    </div>
  );
}
