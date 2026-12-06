import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Mic, Pause, Play, Sparkles, Trash2 } from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import { WindowedList } from '../components/common/WindowedList';
import { askLaxAi, isAiConfigured, selectBoundedNotesContext } from '../services/aiService';
import {
  compilePodcastScriptFromNotes,
  splitSpeechChunks,
  stripMarkdownForSpeech,
} from '../services/contentCompilers';
import {
  isNativeAndroid,
  startNativeTtsPlayback,
} from '../native/laxNativeBridge';
import { formatShortDate } from '../utils/time';

interface PodcastViewProps {
  onBack: () => void;
  onCreateNote: () => void;
}

const MAX_SOURCE_CHIPS = 30;

export function PodcastView({ onBack, onCreateNote }: PodcastViewProps) {
  const { db, activeNotes, attachments, createPodcast, deletePodcast } =
    useLaxDb();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filterQuery, setFilterQuery] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const stopNativeTtsRef = useRef<(() => void) | null>(null);

  const nativeAndroid = isNativeAndroid();
  const webSpeechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;
  const speechSupported = nativeAndroid || webSpeechSupported;
  const aiReady = isAiConfigured(db.profile.aiProvider);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      stopNativeTtsRef.current?.();
      stopNativeTtsRef.current = null;
      if (webSpeechSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [webSpeechSupported]);

  const visibleNotes = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const filtered = q
      ? activeNotes.filter((n) => n.title.toLowerCase().includes(q))
      : activeNotes;
    return filtered.slice(0, MAX_SOURCE_CHIPS);
  }, [activeNotes, filterQuery]);

  const toggleNote = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleGenerate = async (useAi: boolean) => {
    const chosen = activeNotes.filter((n) => selectedIds.includes(n.id));
    if (chosen.length === 0) {
      setError('Select at least one saved note to compile a podcast.');
      return;
    }
    setError(null);
    setNotice(null);
    if (!useAi) {
      const { title, script } = compilePodcastScriptFromNotes(chosen);
      createPodcast({
        title,
        sourceNoteIds: chosen.map((n) => n.id),
        script,
      });
      setSelectedIds([]);
      return;
    }

    const aiPrompt =
      'Turn these notes into a natural, spoken-word audio briefing script in clean plain text (no Markdown symbols, headings, or URLs). Keep transitions crisp and conversational.';
    const bounded = selectBoundedNotesContext({
      prompt: aiPrompt,
      notes: chosen,
      attachments,
    });

    setAiBusy(true);
    try {
      const base = compilePodcastScriptFromNotes(chosen);
      const script = await askLaxAi({
        prompt: aiPrompt,
        notes: chosen,
        attachments,
        config: db.profile.aiProvider,
      });
      createPodcast({
        title: `${base.title} (AI Briefing)`,
        sourceNoteIds: chosen.map((n) => n.id),
        script,
      });
      if (bounded.truncated) {
        setNotice(
          `AI briefing summarized ${bounded.selectedNotes.length} of ${chosen.length} selected note(s) within the 24,000-character AI context budget.`,
        );
      }
      setSelectedIds([]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to generate AI script.',
      );
    } finally {
      setAiBusy(false);
    }
  };

  const stopPlayback = () => {
    cancelledRef.current = true;
    stopNativeTtsRef.current?.();
    stopNativeTtsRef.current = null;
    if (webSpeechSupported) {
      window.speechSynthesis.cancel();
    }
    setPlayingId(null);
  };

  const handlePlayToggle = (id: string, script: string) => {
    if (!speechSupported) {
      setError('Text-to-speech synthesis is unavailable on this device.');
      return;
    }
    if (playingId === id) {
      stopPlayback();
      return;
    }

    const cleanScript = stripMarkdownForSpeech(script) || script.trim();
    if (!cleanScript) {
      setError('This episode has no speakable text.');
      return;
    }

    if (nativeAndroid) {
      setError(null);
      cancelledRef.current = false;
      stopNativeTtsRef.current?.();
      setPlayingId(id);
      stopNativeTtsRef.current = startNativeTtsPlayback(cleanScript, {
        onEnd: () => {
          stopNativeTtsRef.current = null;
          setPlayingId(null);
        },
        onError: (msg) => {
          stopNativeTtsRef.current = null;
          setPlayingId(null);
          setError(msg);
        },
      });
      return;
    }

    const chunks = splitSpeechChunks(cleanScript);
    if (chunks.length === 0) {
      setError('This episode has no speakable text.');
      return;
    }

    setError(null);
    cancelledRef.current = false;
    window.speechSynthesis.cancel();
    setPlayingId(id);

    const speakNext = (index: number) => {
      if (cancelledRef.current || index >= chunks.length) {
        setPlayingId(null);
        return;
      }
      try {
        const utterance = new SpeechSynthesisUtterance(chunks[index]);
        utterance.onend = () => {
          if (!cancelledRef.current) speakNext(index + 1);
        };
        utterance.onerror = (evt) => {
          cancelledRef.current = true;
          setPlayingId(null);
          const errCode = (evt as { error?: string }).error;
          if (errCode && errCode !== 'canceled' && errCode !== 'interrupted') {
            setError(`Audio playback failed (${errCode}).`);
          }
        };
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        cancelledRef.current = true;
        setPlayingId(null);
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to start speech synthesis.',
        );
      }
    };

    speakNext(0);
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden px-7 pt-4">
      <div className="flex items-center gap-3 mb-5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home"
          className="w-9 h-9 glass-pill rounded-full flex items-center justify-center"
        >
          <ArrowLeft className="w-4 h-4 text-white" />
        </button>
        <div>
          <h1 className="text-xl font-semibold text-white">Create Podcast</h1>
          <p className="text-[11px] text-zinc-500">
            Turn your local notes into spoken audio
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 px-4 py-2.5 rounded-2xl bg-red-500/15 border border-red-500/30 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mb-3 px-4 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-100"
        >
          {notice}
        </div>
      )}

      <div className="flex-1 overflow-y-auto hide-scrollbar pb-32 space-y-6">
        <section className="glass-folder rounded-[28px] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Select source notes
            </h2>
            <span className="text-[11px] text-zinc-500">
              {selectedIds.length} selected
            </span>
          </div>

          {activeNotes.length === 0 ? (
            <div className="text-center py-4">
              <p className="text-xs text-zinc-500 mb-3">
                You need at least one saved note to generate a podcast.
              </p>
              <button
                type="button"
                onClick={onCreateNote}
                className="px-4 py-2 glass-pill rounded-full text-xs text-white"
              >
                Create Note
              </button>
            </div>
          ) : (
            <>
              {activeNotes.length > 12 && (
                <input
                  type="search"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Filter notes for podcast..."
                  aria-label="Filter podcast source notes"
                  className="w-full glass-pill rounded-full px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                />
              )}
              <div className="flex flex-wrap gap-2">
                {visibleNotes.map((note) => {
                  const active = selectedIds.includes(note.id);
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => toggleNote(note.id)}
                      className={`px-3.5 py-2 rounded-full text-xs border transition-colors ${
                        active
                          ? 'nav-pill-orange text-black font-semibold border-transparent'
                          : 'glass-pill text-zinc-300'
                      }`}
                    >
                      {note.title}
                    </button>
                  );
                })}
              </div>
              {selectedIds.length > 12 && (
                <p className="text-[11px] text-amber-300">
                  AI briefing includes up to 12 notes (24,000 characters max); local compilation includes all {selectedIds.length} selected notes.
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleGenerate(false)}
                  disabled={selectedIds.length === 0 || aiBusy}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-full nav-pill-orange text-black text-xs font-semibold disabled:opacity-40"
                >
                  <Mic className="w-4 h-4" />
                  Compile Podcast Episode
                </button>
                {aiReady && (
                  <button
                    type="button"
                    onClick={() => void handleGenerate(true)}
                    disabled={selectedIds.length === 0 || aiBusy}
                    aria-label="Generate AI spoken briefing"
                    className="px-4 flex items-center justify-center gap-1.5 py-3 rounded-full nav-pill-purple text-white text-xs font-semibold disabled:opacity-40"
                  >
                    <Sparkles className="w-4 h-4" />
                    {aiBusy ? 'Writing...' : 'AI'}
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-white">Saved Episodes</h2>
          {db.podcasts.length === 0 ? (
            <div className="glass-pill rounded-[24px] p-6 text-center">
              <p className="text-xs text-zinc-500">
                No podcast episodes compiled yet.
              </p>
            </div>
          ) : (
            <WindowedList
              items={db.podcasts}
              keyExtractor={(ep) => ep.id}
              className="space-y-3"
              renderItem={(ep) => {
                const isPlaying = playingId === ep.id;
                return (
                  <div className="glass-pill rounded-[24px] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-medium text-white truncate">
                          {ep.title}
                        </h3>
                        <p className="text-[10px] text-zinc-500">
                          {formatShortDate(ep.createdAt)} ·{' '}
                          {ep.sourceNoteIds.length} source note(s)
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePlayToggle(ep.id, ep.script)}
                          aria-label={isPlaying ? 'Stop playback' : 'Play episode'}
                          className="w-9 h-9 nav-pill-purple rounded-full flex items-center justify-center text-white"
                        >
                          {isPlaying ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isPlaying) stopPlayback();
                            deletePodcast(ep.id);
                          }}
                          aria-label="Delete episode"
                          className="w-9 h-9 glass-pill rounded-full flex items-center justify-center text-zinc-400 hover:text-red-300"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-400 whitespace-pre-wrap line-clamp-3">
                      {ep.script}
                    </p>
                  </div>
                );
              }}
            />
          )}
        </section>
      </div>
    </div>
  );
}
