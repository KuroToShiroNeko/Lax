import { FilePlus2 } from 'lucide-react';
import type { FolderRecord, NoteRecord } from '../../types/lax';
import { NoteCard } from './NoteCard';

interface LatestNotesSectionProps {
  notes: NoteRecord[];
  folders: FolderRecord[];
  onOpenNote: (note: NoteRecord) => void;
  onSeeAll: () => void;
  onCreateNote: () => void;
}

export function LatestNotesSection({
  notes,
  folders,
  onOpenNote,
  onSeeAll,
  onCreateNote,
}: LatestNotesSectionProps) {
  const folderNameById = (folderId: string | null) => {
    if (!folderId) return null;
    return folders.find((f) => f.id === folderId)?.name ?? null;
  };

  return (
    <section className="px-7 pb-32">
      <div className="flex justify-between items-center mb-5">
        <h2 className="text-sm font-semibold text-white">Latest Notes</h2>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onCreateNote}
            className="text-zinc-400 hover:text-white text-xs transition-colors"
          >
            + New
          </button>
          {notes.length > 0 && (
            <button
              id="notes-see-all"
              type="button"
              onClick={onSeeAll}
              className="text-zinc-500 hover:text-white text-xs transition-colors"
            >
              See all
            </button>
          )}
        </div>
      </div>

      {notes.length === 0 ? (
        <button
          type="button"
          onClick={onCreateNote}
          className="w-full glass-pill rounded-[24px] p-6 flex flex-col items-center justify-center gap-2 text-center hover:border-white/20 transition-colors active:scale-[0.99]"
        >
          <div className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center mb-1">
            <FilePlus2 className="w-5 h-5 text-white" />
          </div>
          <p className="text-sm font-medium text-white">No notes yet</p>
          <p className="text-[11px] text-zinc-500">
            Create your first note — saved automatically in local storage
          </p>
        </button>
      ) : (
        <div className="space-y-4">
          {notes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              folderName={folderNameById(note.folderId)}
              onOpen={onOpenNote}
            />
          ))}
        </div>
      )}
    </section>
  );
}
