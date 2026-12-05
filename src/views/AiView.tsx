import React, { useMemo, useState } from 'react';
import { FilePlus, Send, Settings, Sparkles, Trash2 } from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import { WindowedList } from '../components/common/WindowedList';
import { InlineMarkdown } from '../editor/components/InlineMarkdown';
import {
  AI_PROVIDER_PRESETS,
  AiNotConfiguredError,
  askLaxAi,
  compileNotesIntoOutline,
  isAiConfigured,
  resolveProviderId,
} from '../services/aiService';

interface AiViewProps {
  mode: 'chat' | 'ai';
  onOpenSettings: () => void;
  onNoteCreated: () => void;
  onOpenCitedNote?: (title: string) => void;
}

const QUICK_PROMPTS = [
  'Summarize my notes clearly',
  'Extract key action items',
  'Create a structured study guide',
];

const MAX_CHIP_PILLS = 30;

export function AiView({
  mode,
  onOpenSettings,
  onNoteCreated,
  onOpenCitedNote,
}: AiViewProps) {
  const {
    db,
    activeNotes,
    attachments,
    vaultIndex,
    appendChatMessage,
    clearChat,
    createNote,
  } = useLaxDb();
  const [prompt, setPrompt] = useState('');
  const [chipQuery, setChipQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);

  const configured = isAiConfigured(db.profile.aiProvider);
  const providerId = resolveProviderId(db.profile.aiProvider);
  const providerPreset = AI_PROVIDER_PRESETS[providerId];
  const activeModel =
    db.profile.aiProvider?.model || providerPreset.defaultModel;

  const visibleChipNotes = useMemo(() => {
    const q = chipQuery.trim().toLowerCase();
    const list = q
      ? activeNotes.filter((n) => n.title.toLowerCase().includes(q))
      : activeNotes;
    return list.slice(0, MAX_CHIP_PILLS);
  }, [activeNotes, chipQuery]);

  const toggleNoteSelection = (id: string) => {
    setSelectedNoteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const runPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError(null);
    setPrompt('');
    appendChatMessage({ role: 'user', content: trimmed });

    const contextNotes =
      selectedNoteIds.length > 0
        ? activeNotes.filter((n) => selectedNoteIds.includes(n.id))
        : activeNotes;

    setLoading(true);
    try {
      const reply = await askLaxAi({
        prompt: trimmed,
        notes: contextNotes,
        config: db.profile.aiProvider,
        index: vaultIndex,
      });
      appendChatMessage({ role: 'assistant', content: reply });
    } catch (err) {
      if (err instanceof AiNotConfiguredError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'AI request failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await runPrompt(prompt);
  };

  const handleCompileSelected = () => {
    const chosen = activeNotes.filter((n) => selectedNoteIds.includes(n.id));
    if (chosen.length === 0) {
      setError('Select one or more notes above to compile a structured draft.');
      return;
    }
    const compiled = compileNotesIntoOutline(chosen);
    createNote({
      title: compiled.title,
      content: compiled.content,
      category: 'Compiled',
    });
    setSelectedNoteIds([]);
    setError(null);
    onNoteCreated();
  };

  const handleSaveReplyAsNote = (content: string) => {
    const firstLine = content.split('\n')[0]?.replace(/^#+\s*/, '').slice(0, 60);
    createNote({
      title: firstLine || 'Lax AI Note',
      content,
      category: 'AI',
    });
    onNoteCreated();
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden px-7 pt-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 nav-pill-purple rounded-full flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">
              {mode === 'ai' ? 'Lax AI Studio' : 'Notes Chat'}
            </h1>
            <p className="text-[11px] text-zinc-500">
              {configured
                ? `${providerPreset.name} · ${activeModel}`
                : 'No AI provider configured'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {db.chatSessions.length > 0 && (
            <button
              type="button"
              onClick={clearChat}
              aria-label="Clear chat history"
              className="w-10 h-10 glass-pill rounded-full flex items-center justify-center text-zinc-400"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Configure AI provider"
            className="w-10 h-10 glass-pill rounded-full flex items-center justify-center text-white"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!configured && (
        <div className="glass-pill rounded-[24px] p-4 mb-4 flex items-center justify-between gap-3">
          <p className="text-xs text-zinc-300 leading-relaxed">
            Add an OpenAI, Grok, or Gemini API key in Settings to chat with your
            notes, or select notes below to combine them locally.
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 px-4 py-2 rounded-full bg-white text-black text-xs font-semibold"
          >
            Setup
          </button>
        </div>
      )}

      {activeNotes.length > 0 && (
        <div className="mb-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-500">
              Context notes ({selectedNoteIds.length || 'auto-ranked'})
            </span>
            {selectedNoteIds.length > 0 && (
              <button
                type="button"
                onClick={handleCompileSelected}
                className="text-[11px] text-[#A78BFA] hover:underline"
              >
                Combine into Note
              </button>
            )}
          </div>
          {activeNotes.length > 12 && (
            <input
              type="search"
              value={chipQuery}
              onChange={(e) => setChipQuery(e.target.value)}
              placeholder="Filter context notes..."
              aria-label="Filter context notes"
              className="w-full glass-pill rounded-full px-3.5 py-1.5 text-[11px] text-white placeholder:text-zinc-500 focus:outline-none"
            />
          )}
          <div className="flex gap-2 overflow-x-auto hide-scrollbar">
            {visibleChipNotes.map((note) => {
              const active = selectedNoteIds.includes(note.id);
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => toggleNoteSelection(note.id)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-[11px] border transition-colors ${
                    active
                      ? 'nav-pill-purple text-white border-transparent'
                      : 'glass-pill text-zinc-300'
                  }`}
                >
                  {note.title}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {configured && activeNotes.length > 0 && (
        <div className="flex gap-2 overflow-x-auto hide-scrollbar mb-3 shrink-0">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => runPrompt(q)}
              className="shrink-0 px-3 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white disabled:opacity-40"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="mb-3 px-4 py-2.5 rounded-2xl bg-red-500/15 border border-red-500/30 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto hide-scrollbar space-y-3 pb-4">
        {db.chatSessions.length === 0 ? (
          <div className="glass-pill rounded-[24px] p-6 text-center mt-4">
            <p className="text-sm font-medium text-white mb-1">
              {loading ? 'Thinking...' : 'No messages yet'}
            </p>
            <p className="text-xs text-zinc-500">
              Ask a question grounded in your local notes or combine selected
              notes into a single draft.
            </p>
          </div>
        ) : (
          <WindowedList
            items={db.chatSessions}
            keyExtractor={(msg) => msg.id}
            className="space-y-3"
            renderItem={(msg) => (
              <div
                className={`rounded-[24px] p-4 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-white/10 text-white ml-8'
                    : 'glass-pill text-zinc-200 mr-4'
                }`}
              >
                <div className="whitespace-pre-wrap">
                  <InlineMarkdown
                    text={msg.content}
                    attachments={attachments}
                    onOpenWikilink={(target) => onOpenCitedNote?.(target)}
                  />
                </div>
                {msg.role === 'assistant' && (
                  <button
                    type="button"
                    onClick={() => handleSaveReplyAsNote(msg.content)}
                    className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#FF8C69] hover:underline"
                  >
                    <FilePlus className="w-3.5 h-3.5" />
                    Save as Note
                  </button>
                )}
              </div>
            )}
          />
        )}
      </div>

      <form onSubmit={handleSend} className="pb-28 pt-2 flex items-center gap-2">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={
            configured
              ? `Ask ${providerPreset.name} about your notes...`
              : 'Configure AI in Settings first...'
          }
          className="flex-1 glass-pill rounded-full px-4 py-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
        />
        <button
          type="submit"
          disabled={loading || !prompt.trim()}
          aria-label="Send message"
          className="w-11 h-11 nav-pill-purple rounded-full flex items-center justify-center text-white disabled:opacity-40"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
