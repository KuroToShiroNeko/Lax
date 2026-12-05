import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Search } from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import { NoteCard } from '../components/home/NoteCard';
import { WindowedList } from '../components/common/WindowedList';
import { searchNotes } from '../search/searchEngine';
import type { NoteRecord } from '../types/lax';

interface NotesViewProps {
  selectedFolderId: string | null;
  onClearFolderFilter: () => void;
  onCreateNote: () => void;
  onOpenNote: (note: NoteRecord) => void;
}

export function NotesView({
  selectedFolderId,
  onClearFolderFilter,
  onCreateNote,
  onOpenNote,
}: NotesViewProps) {
  const { activeFolders, activeNotes, attachments, vaultIndex } = useLaxDb();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 100);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const activeFolder = useMemo(
    () => activeFolders.find((f) => f.id === selectedFolderId) ?? null,
    [activeFolders, selectedFolderId],
  );

  const notes = useMemo(() => {
    if (!debouncedSearch.trim()) {
      return selectedFolderId
        ? activeNotes.filter((n) => n.folderId === selectedFolderId)
        : activeNotes;
    }
    const hits = searchNotes({
      notes: activeNotes,
      folders: activeFolders,
      attachments,
      rawQuery: debouncedSearch,
      index: vaultIndex,
    });
    return selectedFolderId
      ? hits
          .filter((h) => h.note.folderId === selectedFolderId)
          .map((h) => h.note)
      : hits.map((h) => h.note);
  }, [
    activeNotes,
    activeFolders,
    attachments,
    vaultIndex,
    selectedFolderId,
    debouncedSearch,
  ]);

  const folderNameMap = useMemo(
    () => new Map(activeFolders.map((f) => [f.id, f.name])),
    [activeFolders],
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden px-7 pt-4">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          {activeFolder && (
            <button
              type="button"
              onClick={onClearFolderFilter}
              aria-label="All notes"
              className="w-9 h-9 glass-pill rounded-full flex items-center justify-center"
            >
              <ArrowLeft className="w-4 h-4 text-white" />
            </button>
          )}
          <div>
            <h1 className="text-xl font-semibold text-white">
              {activeFolder ? activeFolder.name : 'My Notes'}
            </h1>
            <p className="text-[11px] text-zinc-500">
              {notes.length} {notes.length === 1 ? 'note' : 'notes'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCreateNote}
          className="flex items-center gap-1.5 px-4 py-2.5 nav-pill-orange rounded-full text-xs font-semibold text-black active:scale-95 transition-transform"
        >
          <Plus className="w-4 h-4" />
          New Note
        </button>
      </div>

      <div className="relative mb-5">
        <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search notes by title, content, or tag..."
          className="w-full glass-pill rounded-full pl-11 pr-4 py-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
        />
      </div>

      <div className="flex-1 overflow-y-auto hide-scrollbar pb-32">
        {notes.length === 0 ? (
          <div className="glass-pill rounded-[24px] p-8 text-center">
            <p className="text-sm font-medium text-white mb-1">
              {searchInput ? 'No matching notes' : 'No notes yet'}
            </p>
            <p className="text-xs text-zinc-500 mb-4">
              {searchInput
                ? 'Try another search query.'
                : 'Tap New Note to write and save to your local database.'}
            </p>
            {!searchInput && (
              <button
                type="button"
                onClick={onCreateNote}
                className="px-5 py-2.5 glass-pill rounded-full text-xs font-medium text-white"
              >
                Create Note
              </button>
            )}
          </div>
        ) : (
          <WindowedList
            items={notes}
            keyExtractor={(note) => note.id}
            className="space-y-4"
            renderItem={(note) => (
              <NoteCard
                note={note}
                folderName={
                  note.folderId ? folderNameMap.get(note.folderId) ?? null : null
                }
                onOpen={onOpenNote}
              />
            )}
          />
        )}
      </div>
    </div>
  );
}
