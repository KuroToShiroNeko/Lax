import React from 'react';
import { Code2, Eye, Mic, Paperclip, Redo2, Undo2 } from 'lucide-react';
import { isVoiceCaptureSupported } from '../../utils/voice';

interface EditorToolbarProps {
  mode: 'hybrid' | 'source';
  onToggleMode: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  listening: boolean;
  onToggleVoice: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFilesSelected: (files: FileList) => void;
}

export function EditorToolbar({
  mode,
  onToggleMode,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  listening,
  onToggleVoice,
  fileInputRef,
  onFilesSelected,
}: EditorToolbarProps) {
  return (
    <div className="shrink-0 flex items-center justify-between gap-2 pb-3 mb-2 border-b border-white/10">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleMode}
          aria-label={
            mode === 'hybrid'
              ? 'Switch to Markdown source'
              : 'Switch to Live Hybrid preview'
          }
          className="flex items-center gap-1.5 px-3 py-1.5 glass-pill rounded-full text-[11px] font-medium text-zinc-200"
        >
          {mode === 'hybrid' ? (
            <>
              <Code2 className="w-3.5 h-3.5" />
              Source
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5" />
              Live
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-zinc-300 disabled:opacity-30"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-zinc-300 disabled:opacity-30"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        {isVoiceCaptureSupported() && (
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={
              listening ? 'Stop voice dictation' : 'Start voice dictation'
            }
            className={`w-8 h-8 rounded-full flex items-center justify-center ${
              listening
                ? 'bg-red-500 text-white animate-pulse'
                : 'glass-pill text-zinc-300'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Attach image or PDF"
          className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-zinc-300"
        >
          <Paperclip className="w-3.5 h-3.5" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,text/*,.md"
          onChange={(e) => {
            if (e.target.files) onFilesSelected(e.target.files);
            e.target.value = '';
          }}
          className="sr-only"
        />
      </div>
    </div>
  );
}
