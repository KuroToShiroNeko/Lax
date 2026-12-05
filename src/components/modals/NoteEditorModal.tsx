import React, { useEffect, useState } from 'react';
import { Pin, Trash2, X } from 'lucide-react';
import type { FolderRecord, NoteRecord } from '../../types/lax';

interface NoteEditorModalProps {
  open: boolean;
  note: NoteRecord | null;
  defaultFolderId?: string | null;
  folders: FolderRecord[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    title: string;
    content: string;
    category: string;
    folderId: string | null;
    pinned: boolean;
  }) => void;
  onDelete?: (id: string) => void;
}

export function NoteEditorModal({
  open,
  note,
  defaultFolderId = null,
  folders,
  onClose,
  onSave,
  onDelete,
}: NoteEditorModalProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (note) {
      setTitle(note.title);
      setContent(note.content);
      setCategory(note.category);
      setFolderId(note.folderId);
      setPinned(note.pinned);
    } else {
      setTitle('');
      setContent('');
      setCategory('');
      setFolderId(defaultFolderId);
      setPinned(false);
    }
    setError(null);
  }, [open, note, defaultFolderId]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) {
      setError('Add a title or write some note content.');
      return;
    }
    onSave({
      id: note?.id,
      title,
      content,
      category,
      folderId,
      pinned,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={note ? 'Edit Note' : 'New Note'}
      className="absolute inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col safe-pt"
    >
      <form onSubmit={handleSubmit} className="flex flex-col h-full px-6 py-4">
        <div className="flex items-center justify-between mb-5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="w-11 h-11 glass-pill rounded-full flex items-center justify-center active:scale-95 transition-transform"
          >
            <X className="w-5 h-5 text-white" />
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPinned((p) => !p)}
              aria-label={pinned ? 'Unpin note' : 'Pin note'}
              className={`w-11 h-11 rounded-full flex items-center justify-center border transition-colors active:scale-95 ${
                pinned
                  ? 'nav-pill-orange text-black border-transparent'
                  : 'glass-pill text-white border-white/10'
              }`}
            >
              <Pin className="w-4 h-4" />
            </button>
            {note && onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete(note.id);
                  onClose();
                }}
                aria-label="Delete note"
                className="w-11 h-11 glass-pill rounded-full flex items-center justify-center text-red-400 hover:bg-red-500/20 active:scale-95"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="px-5 py-3 rounded-full nav-pill-orange text-black text-xs font-semibold active:scale-95 transition-transform"
            >
              Save
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-3 px-4 py-2 rounded-2xl bg-red-500/15 border border-red-500/30 text-xs text-red-200">
            {error}
          </div>
        )}

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Note title..."
          className="w-full bg-transparent text-xl font-semibold text-white placeholder:text-zinc-600 focus:outline-none mb-4"
        />

        <div className="grid grid-cols-2 gap-3 mb-4">
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Tag / category"
            className="glass-pill rounded-2xl px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
          />
          <select
            value={folderId ?? ''}
            onChange={(e) => setFolderId(e.target.value || null)}
            aria-label="Folder"
            className="glass-pill rounded-2xl px-3.5 py-2.5 text-xs text-white bg-zinc-950 focus:outline-none focus:border-white/30"
          >
            <option value="">No folder</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        </div>

        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Start writing your thoughts..."
          className="flex-1 w-full bg-transparent text-sm text-zinc-200 placeholder:text-zinc-600 leading-relaxed resize-none focus:outline-none hide-scrollbar"
        />
      </form>
    </div>
  );
}
