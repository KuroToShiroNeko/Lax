import type { FolderRecord } from '../../types/lax';

interface FolderCardProps {
  folder: FolderRecord;
  noteCount: number;
  onSelect: (folder: FolderRecord) => void;
}

export function FolderCard({ folder, noteCount, onSelect }: FolderCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(folder)}
      className="flex flex-col items-center gap-2.5 shrink-0 group transition-transform active:scale-95"
    >
      <div className="w-[76px] h-[64px] bg-zinc-900 rounded-xl relative border border-white/5 group-hover:border-white/20 transition-colors">
        <div className="absolute top-0 left-0 w-full h-full bg-zinc-800 rounded-xl transform translate-y-1 scale-95 opacity-50" />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
          <div className="w-10 h-0.5 bg-white/15 rounded-full" />
          {noteCount > 0 && (
            <span className="text-[10px] text-zinc-400 font-medium">
              {noteCount}
            </span>
          )}
        </div>
      </div>
      <span className="text-[11px] text-zinc-400 group-hover:text-white transition-colors max-w-[76px] truncate">
        {folder.name}
      </span>
    </button>
  );
}
