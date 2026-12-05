import { FolderPlus } from 'lucide-react';
import type { FolderRecord, NoteRecord } from '../../types/lax';
import { FolderCard } from './FolderCard';

interface FolderCarouselProps {
  folders: FolderRecord[];
  notes: NoteRecord[];
  onSelectFolder: (folder: FolderRecord) => void;
  onSeeAll: () => void;
  onCreateFolder: () => void;
}

export function FolderCarousel({
  folders,
  notes,
  onSelectFolder,
  onSeeAll,
  onCreateFolder,
}: FolderCarouselProps) {
  const countByFolder = (folderId: string) =>
    notes.filter((n) => n.folderId === folderId).length;

  return (
    <section className="px-7 mb-10">
      <div className="flex justify-between items-center mb-5">
        <h2 className="text-sm font-semibold text-white">My folders</h2>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onCreateFolder}
            className="text-zinc-400 hover:text-white text-xs transition-colors"
          >
            + New
          </button>
          {folders.length > 0 && (
            <button
              id="folders-see-all"
              type="button"
              onClick={onSeeAll}
              className="text-zinc-500 hover:text-white text-xs transition-colors"
            >
              See all
            </button>
          )}
        </div>
      </div>

      {folders.length === 0 ? (
        <button
          type="button"
          onClick={onCreateFolder}
          className="w-full glass-folder rounded-2xl p-4 flex items-center gap-3 text-left hover:border-white/20 transition-colors active:scale-[0.99]"
        >
          <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
            <FolderPlus className="w-4 h-4 text-zinc-300" />
          </div>
          <div>
            <p className="text-xs font-medium text-white">No folders yet</p>
            <p className="text-[11px] text-zinc-500">
              Tap to organize notes into your first folder
            </p>
          </div>
        </button>
      ) : (
        <div className="flex gap-4 overflow-x-auto hide-scrollbar pb-1">
          {folders.map((folder) => (
            <FolderCard
              key={folder.id}
              folder={folder}
              noteCount={countByFolder(folder.id)}
              onSelect={onSelectFolder}
            />
          ))}
        </div>
      )}
    </section>
  );
}
