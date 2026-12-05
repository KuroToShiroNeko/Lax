import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Mic, Pause, Play, Trash2 } from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import { WindowedList } from '../components/common/WindowedList';
import { compilePodcastScriptFromNotes } from '../services/aiService';
import { formatShortDate } from '../utils/time';

interface PodcastViewProps {
  onBack: () => void;
  onCreateNote: () => void;
}

const MAX_SOURCE_CHIPS = 30;

export function PodcastView({ onBack, onCreateNote }: PodcastViewProps) {
  const { db, activeNotes, createPodcast, deletePodcast } = useLaxDb();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filterQuery, setFilterQuery] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    return () => {
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speechSupported]);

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

  const handleGenerate = () => {
    const chosen = activeNotes.filter((n) => selectedIds.includes(n.id));
    if (chosen.length === 0) {
      setError('Select at least one saved note to compile a podcast.');
      return;
    }
    const { title, script } = compilePodcastScriptFromNotes(chosen);
    createPodcast({
      title,
      sourceNoteIds: chosen.map((n) => n.id),
      script,
    });
    setSelectedIds([]);
    setError(null);
  };

  const handlePlayToggle = (id: string, script: string) => {
    if (!speechSupported) {
      setError('Speech synthesis is unavailable on this device.');
      return;
    }
    if (playingId === id) {
      window.speechSynthesis.cancel();
      setPlayingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(script);
    utterance.onend = () => setPlayingId(null);
    utterance.onerror = () => setPlayingId(null);
    setPlayingId(id);
    window.speechSynthesis.speak(utterance);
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
        <div className="mb-3 px-4 py-2.5 rounded-2xl bg-red-500/15 border border-red-500/30 text-xs text-red-200">
          {error}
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
              <button
                type="button"
                onClick={handleGenerate}
                disabled={selectedIds.length === 0}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-full nav-pill-orange text-black text-xs font-semibold disabled:opacity-40"
              >
                <Mic className="w-4 h-4" />
                Compile Podcast Episode
              </button>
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
                            if (isPlaying && speechSupported) {
                              window.speechSynthesis.cancel();
                              setPlayingId(null);
                            }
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
