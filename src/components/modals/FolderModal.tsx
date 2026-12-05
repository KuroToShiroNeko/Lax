import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { FolderRecord } from '../../types/lax';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';

interface FolderModalProps {
  open: boolean;
  folder?: FolderRecord | null;
  onClose: () => void;
  onSubmit: (name: string, folderId?: string) => void;
}

export function FolderModal({
  open,
  folder,
  onClose,
  onSubmit,
}: FolderModalProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalAccessibility(open, dialogRef);

  useEffect(() => {
    if (!open) return;
    setName(folder?.name ?? '');
    setError(null);
  }, [open, folder]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a folder name.');
      return;
    }
    onSubmit(name.trim(), folder?.id);
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={folder ? 'Rename Folder' : 'New Folder'}
      onClick={onClose}
      className="absolute inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-end sm:items-center justify-center p-5"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full glass-folder rounded-[32px] p-6 bg-zinc-950/90"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-white">
            {folder ? 'Rename Folder' : 'New Folder'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close folder dialog"
            className="w-8 h-8 glass-pill rounded-full flex items-center justify-center"
          >
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {error && (
          <p className="text-xs text-red-300 mb-3">{error}</p>
        )}

        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Folder name..."
          autoFocus
          className="w-full glass-pill rounded-2xl px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 mb-5"
        />

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 glass-pill rounded-full text-xs font-medium text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2.5 nav-pill-orange rounded-full text-xs font-semibold text-black"
          >
            {folder ? 'Save' : 'Create'}
          </button>
        </div>
      </form>
    </div>
  );
}
