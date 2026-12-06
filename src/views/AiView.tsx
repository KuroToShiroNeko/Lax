import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FilePlus,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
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
  type AgentPendingProposal,
  type AgentToolExecutionLog,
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
const MAX_CHAT_HISTORY_TURNS = 16;

export function AiView({
  mode,
  onOpenSettings,
  onNoteCreated,
  onOpenCitedNote,
}: AiViewProps) {
  const {
    db,
    activeFolders,
    activeNotes,
    attachments,
    vaultIndex,
    appendChatMessage,
    clearChat,
    createNote,
    updateNote,
    deleteNote,
    getOrCreateDailyNote,
    toggleTaskAtLine,
  } = useLaxDb();
  const [prompt, setPrompt] = useState('');
  const [failedPrompt, setFailedPrompt] = useState<string | null>(null);
  const [chipQuery, setChipQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [lastToolLogs, setLastToolLogs] = useState<AgentToolExecutionLog[]>([]);
  const [pendingProposals, setPendingProposals] = useState<AgentPendingProposal[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const configured = isAiConfigured(db.profile.aiProvider);
  const providerId = resolveProviderId(db.profile.aiProvider);
  const providerPreset = AI_PROVIDER_PRESETS[providerId];
  const activeModel =
    db.profile.aiProvider?.model || providerPreset.defaultModel;

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [db.chatSessions.length, loading]);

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
    setFailedPrompt(null);
    setLastToolLogs([]);

    const history = db.chatSessions
      .slice(-MAX_CHAT_HISTORY_TURNS)
      .map((m) => ({ role: m.role, content: m.content }));

    const contextNotes =
      selectedNoteIds.length > 0
        ? activeNotes.filter((n) => selectedNoteIds.includes(n.id))
        : activeNotes;

    const actionsLog: AgentToolExecutionLog[] = [];
    setLoading(true);
    try {
      const reply = await askLaxAi({
        prompt: trimmed,
        notes: contextNotes,
        attachments,
        config: db.profile.aiProvider,
        index: vaultIndex,
        history,
        toolContext: {
          notes: activeNotes,
          folders: activeFolders,
          index: vaultIndex,
          requireDestructiveConfirm: true,
          onPendingProposal: (proposal) =>
            setPendingProposals((prev) => [...prev, proposal]),
          createNote,
          updateNote,
          deleteNote,
          getOrCreateDailyNote,
          toggleTaskAtLine,
        },
        actionsLog,
      });

      appendChatMessage({ role: 'user', content: trimmed });
      appendChatMessage({
        role: 'assistant',
        content: reply,
        actionsLog: actionsLog.length > 0 ? actionsLog : undefined,
      });
      setLastToolLogs(actionsLog);
      setPrompt('');
    } catch (err) {
      setFailedPrompt(trimmed);
      setPrompt((cur) => cur || trimmed);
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
              onClick={() => {
                clearChat();
                setLastToolLogs([]);
              }}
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
            Add an OpenAI, Grok, Gemini, Ollama, or Custom endpoint in Settings
            to chat with your notes, or select notes below to combine locally.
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
              Context notes ({selectedNoteIds.length || 'auto-ranked + tools'})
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
              onClick={() => void runPrompt(q)}
              className="shrink-0 px-3 py-1.5 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white disabled:opacity-40"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-3 px-4 py-2.5 rounded-2xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 flex items-center justify-between gap-2"
        >
          <span className="break-words">{error}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-medium text-white hover:bg-white/20"
            >
              <Settings className="w-3 h-3" />
              API Settings
            </button>
            {failedPrompt && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void runPrompt(failedPrompt)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                <RotateCcw className="w-3 h-3" />
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {lastToolLogs.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {lastToolLogs.map((log, i) => (
            <span
              key={`${log.tool}-${i}`}
              className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-[10px] text-emerald-200"
            >
              {log.summary}
            </span>
          ))}
        </div>
      )}

      {pendingProposals.map((proposal) => (
        <div
          key={proposal.id}
          role="alert"
          className="mb-2 px-3.5 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-xs text-amber-100 flex items-center justify-between gap-2"
        >
          <span className="truncate">{proposal.summary}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setPendingProposals((prev) =>
                  prev.filter((p) => p.id !== proposal.id),
                )
              }
              className="px-2.5 py-1 rounded-full glass-pill text-[10px] text-white"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => {
                if (proposal.tool === 'delete_note') {
                  deleteNote(proposal.noteId);
                } else if (proposal.nextContent !== undefined) {
                  updateNote(proposal.noteId, { content: proposal.nextContent });
                }
                setPendingProposals((prev) =>
                  prev.filter((p) => p.id !== proposal.id),
                );
                setLastToolLogs((prev) => [
                  ...prev,
                  { tool: proposal.tool, summary: `Confirmed: ${proposal.summary}` },
                ]);
              }}
              className="px-2.5 py-1 rounded-full nav-pill-orange text-black text-[10px] font-semibold"
            >
              Approve
            </button>
          </div>
        </div>
      ))}

      <div className="flex-1 overflow-y-auto hide-scrollbar space-y-3 pb-4">
        {db.chatSessions.length === 0 && !loading ? (
          <div className="glass-pill rounded-[24px] p-6 text-center mt-4">
            <p className="text-sm font-medium text-white mb-1">No messages yet</p>
            <p className="text-xs text-zinc-500">
              Ask a question grounded in your local notes or ask Lax AI to
              create notes and tasks directly.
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
                {msg.actionsLog && msg.actionsLog.length > 0 && (
                  <p className="mt-2 pt-2 border-t border-white/10 text-[10px] text-zinc-400 italic">
                    Actions executed: {msg.actionsLog.map((a) => a.summary).join(' · ')}
                  </p>
                )}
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

        {loading && (
          <div
            role="status"
            aria-live="polite"
            className="glass-pill rounded-[24px] p-4 mr-8 text-xs text-zinc-300 flex items-center gap-2"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#A78BFA] animate-pulse" />
            <span>Thinking across your notes...</span>
          </div>
        )}
        <div ref={bottomRef} />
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
