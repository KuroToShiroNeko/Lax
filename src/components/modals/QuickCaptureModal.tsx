import React, { useEffect, useRef, useState } from 'react';
import { Calendar, CheckSquare, FilePlus, Mic, X, Zap } from 'lucide-react';
import { useLaxDb } from '../../context/LaxDbContext';
import { isVoiceCaptureSupported, startVoiceCapture } from '../../utils/voice';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';

interface QuickCaptureModalProps {
  open: boolean;
  initialMode?: 'note' | 'voice' | 'task';
  onClose: () => void;
  onOpenNote?: (noteId: string) => void;
}

type CaptureTarget = 'note' | 'daily' | 'task';

export function QuickCaptureModal({
  open,
  initialMode = 'note',
  onClose,
  onOpenNote,
}: QuickCaptureModalProps) {
  const { createNote, getOrCreateDailyNote, updateNote } = useLaxDb();
  const [target, setTarget] = useState<CaptureTarget>('note');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [listening, setListening] = useState(false);
  const [interimVoice, setInterimVoice] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const stopVoiceRef = useRef<(() => void) | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalAccessibility(open, dialogRef);

  useEffect(() => {
    if (!open) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
      setInterimVoice('');
      setVoiceError(null);
      return;
    }
    setTitle('');
    setBody('');
    setInterimVoice('');
    setVoiceError(null);
    setTarget(initialMode === 'task' ? 'task' : 'note');
    let voiceDelayTimer: number | null = null;
    if (initialMode === 'voice' && isVoiceCaptureSupported()) {
      voiceDelayTimer = window.setTimeout(() => {
        setListening(true);
        stopVoiceRef.current = startVoiceCapture({
          onPartial: (text) => setInterimVoice(text),
          onTranscript: (text) => {
            setInterimVoice('');
            setBody((prev) => (prev ? `${prev} ${text}` : text));
          },
          onEnd: () => {
            setListening(false);
            setInterimVoice('');
          },
          onError: (msg) => {
            setListening(false);
            setInterimVoice('');
            setVoiceError(msg);
          },
        });
      }, 220);
    }
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(focusTimer);
      if (voiceDelayTimer !== null) window.clearTimeout(voiceDelayTimer);
    };
  }, [open, initialMode]);

  if (!open) return null;

  const handleVoiceToggle = () => {
    setVoiceError(null);
    setInterimVoice('');
    if (listening) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
      return;
    }
    setListening(true);
    stopVoiceRef.current = startVoiceCapture({
      onPartial: (text) => setInterimVoice(text),
      onTranscript: (text) => {
        setInterimVoice('');
        setBody((prev) => (prev ? `${prev} ${text}` : text));
      },
      onEnd: () => {
        setListening(false);
        setInterimVoice('');
      },
      onError: (msg) => {
        setListening(false);
        setInterimVoice('');
        setVoiceError(msg);
      },
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedBody = body.trim();
    const trimmedTitle = title.trim();
    if (!trimmedBody && !trimmedTitle) return;

    if (target === 'daily' || target === 'task') {
      const daily = getOrCreateDailyNote();
      const line =
        target === 'task'
          ? `- [ ] ${trimmedBody || trimmedTitle}`
          : trimmedBody || trimmedTitle;
      const nextContent = daily.content.trimEnd()
        ? `${daily.content.trimEnd()}\n${line}`
        : line;
      updateNote(daily.id, { content: nextContent });
      onClose();
      return;
    }

    const created = createNote({
      title: trimmedTitle || trimmedBody.split('\n')[0].slice(0, 60) || 'Quick Note',
      content: trimmedBody || trimmedTitle,
      category: 'Inbox',
    });
    onClose();
    if (onOpenNote) {
      onOpenNote(created.id);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Quick Capture"
      onClick={onClose}
      className="absolute inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-start justify-center p-5 pt-14"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full glass-folder rounded-[28px] p-5 bg-zinc-950/95 border border-white/15 shadow-2xl space-y-4"
      >
        {voiceError && (
          <p className="text-xs text-red-300 bg-red-500/10 border border-red-400/25 rounded-xl px-3 py-2">
            {voiceError}
          </p>
        )}

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 nav-pill-orange rounded-full flex items-center justify-center">
              <Zap className="w-4 h-4 text-black" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Quick Capture</h2>
              <p className="text-[10px] text-zinc-500">Cmd/Ctrl + Shift + N</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isVoiceCaptureSupported() && (
              <button
                type="button"
                onClick={handleVoiceToggle}
                aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                className={`w-9 h-9 rounded-full flex items-center justify-center ${
                  listening
                    ? 'bg-red-500 text-white animate-pulse'
                    : 'glass-pill text-zinc-300'
                }`}
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close quick capture"
              className="w-9 h-9 glass-pill rounded-full flex items-center justify-center text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setTarget('note')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-2xl text-[11px] font-medium border ${
              target === 'note'
                ? 'bg-white text-black border-transparent font-semibold'
                : 'glass-pill text-zinc-300'
            }`}
          >
            <FilePlus className="w-3.5 h-3.5" />
            New Note
          </button>
          <button
            type="button"
            onClick={() => setTarget('daily')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-2xl text-[11px] font-medium border ${
              target === 'daily'
                ? 'bg-white text-black border-transparent font-semibold'
                : 'glass-pill text-zinc-300'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Daily Note
          </button>
          <button
            type="button"
            onClick={() => setTarget('task')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-2xl text-[11px] font-medium border ${
              target === 'task'
                ? 'bg-white text-black border-transparent font-semibold'
                : 'glass-pill text-zinc-300'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            Quick Task
          </button>
        </div>

        {target === 'note' && (
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (optional)..."
            className="w-full glass-pill rounded-2xl px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
          />
        )}

        <textarea
          ref={inputRef}
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              handleSubmit(e);
            }
          }}
          placeholder={
            target === 'task'
              ? 'Task description (@due(YYYY-MM-DD) !high)...'
              : 'Capture thought, #tag, or [[link]]...'
          }
          className="w-full glass-pill rounded-2xl px-4 py-3 text-sm text-white placeholder:text-zinc-500 resize-none focus:outline-none focus:border-white/30"
        />

        {listening && interimVoice && (
          <p className="text-[11px] text-zinc-400 italic px-1 truncate">
            Listening: {interimVoice}
          </p>
        )}

        <div className="flex items-center justify-between">
          <span className="text-[10px] text-zinc-500">
            Cmd/Ctrl + Enter to save
          </span>
          <button
            type="submit"
            className="px-5 py-2.5 nav-pill-orange rounded-full text-xs font-semibold text-black"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
