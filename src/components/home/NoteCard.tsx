import { ArrowUpRight, Pin } from 'lucide-react';
import type { NoteRecord } from '../../types/lax';
import { formatShortDate } from '../../utils/time';

interface NoteCardProps {
  note: NoteRecord;
  folderName?: string | null;
  onOpen: (note: NoteRecord) => void;
}

export function NoteCard({ note, folderName, onOpen }: NoteCardProps) {
  const label = note.category || folderName || 'Note';

  return (
    <button
      type="button"
      onClick={() => onOpen(note)}
      className="w-full text-left glass-pill rounded-[24px] p-5 flex flex-col gap-2 relative overflow-hidden group transition-transform active:scale-[0.99] hover:border-white/20"
    >
      <div className="flex justify-between items-start w-full">
        <span className="text-[10px] text-zinc-500 font-medium uppercase tracking-wider flex items-center gap-1.5">
          {note.pinned && <Pin className="w-3 h-3 text-[#FF8C69]" />}
          {label}
        </span>
        <span className="text-[10px] text-zinc-500">
          {formatShortDate(note.updatedAt)}
        </span>
      </div>
      <div className="flex justify-between items-center w-full gap-3">
        <h3 className="text-sm font-medium text-white truncate">
          {note.title}
        </h3>
        <ArrowUpRight className="w-4 h-4 shrink-0 text-zinc-500 group-hover:text-white transition-colors" />
      </div>
      <p className="text-[11px] text-zinc-500 line-clamp-2 leading-relaxed">
        {note.content || 'Tap to start writing...'}
      </p>
    </button>
  );
}
