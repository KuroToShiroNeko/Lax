import { ArrowLeft, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import type { FolderRecord } from '../types/lax';

interface FoldersViewProps {
  onBack: () => void;
  onSelectFolder: (folder: FolderRecord) => void;
  onCreateFolder: () => void;
  onRenameFolder: (folder: FolderRecord) => void;
}

export function FoldersView({
  onBack,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
}: FoldersViewProps) {
  const { activeFolders, activeNotes, deleteFolder } = useLaxDb();

  const countNotes = (folderId: string) =>
    activeNotes.filter((n) => n.folderId === folderId).length;

  return (
    <div className="flex-1 flex flex-col overflow-hidden px-7 pt-4">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to home"
            className="w-9 h-9 glass-pill rounded-full flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4 text-white" />
          </button>
          <div>
            <h1 className="text-xl font-semibold text-white">My folders</h1>
            <p className="text-[11px] text-zinc-500">
              {activeFolders.length}{' '}
              {activeFolders.length === 1 ? 'folder' : 'folders'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCreateFolder}
          className="flex items-center gap-1.5 px-4 py-2.5 nav-pill-orange rounded-full text-xs font-semibold text-black"
        >
          <FolderPlus className="w-4 h-4" />
          New
        </button>
      </div>

      <div className="flex-1 overflow-y-auto hide-scrollbar pb-32 space-y-3">
        {activeFolders.length === 0 ? (
          <div className="glass-folder rounded-[24px] p-8 text-center">
            <p className="text-sm font-medium text-white mb-1">No folders yet</p>
            <p className="text-xs text-zinc-500 mb-4">
              Create folders to group related notes together.
            </p>
            <button
              type="button"
              onClick={onCreateFolder}
              className="px-5 py-2.5 glass-pill rounded-full text-xs font-medium text-white"
            >
              Create Folder
            </button>
          </div>
        ) : (
          activeFolders.map((folder) => {
            const count = countNotes(folder.id);
            return (
              <div
                key={folder.id}
                className="glass-folder rounded-[24px] p-4 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => onSelectFolder(folder)}
                  className="flex items-center gap-4 flex-1 text-left"
                >
                  <div className="w-14 h-12 bg-zinc-900 rounded-xl relative border border-white/10 shrink-0 flex items-center justify-center">
                    <div className="w-6 h-0.5 bg-white/15 rounded-full" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {folder.name}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {count} {count === 1 ? 'note' : 'notes'}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label={`Rename ${folder.name}`}
                    onClick={() => onRenameFolder(folder)}
                    className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-zinc-300"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${folder.name}`}
                    onClick={() => deleteFolder(folder.id)}
                    className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-zinc-400 hover:text-red-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
