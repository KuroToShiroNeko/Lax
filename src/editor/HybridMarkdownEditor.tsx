import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AttachmentRecord, NoteRecord } from '../types/lax';
import { parseMarkdownBlocks, replaceLinesRange } from './blockParser';
import { htmlToMarkdown } from '../markdown/parsers';
import { ingestAttachmentFile } from '../utils/attachments';
import { startVoiceCapture } from '../utils/voice';
import { getLocalIsoDate } from '../utils/time';
import { useEditorHistory } from './hooks/useEditorHistory';
import {
  AutocompletePopup,
  SLASH_COMMANDS,
  type SlashCommandItem,
} from './components/AutocompletePopup';
import { EditorToolbar } from './components/EditorToolbar';
import {
  MarkdownBlockRenderer,
  type EditingBlockRange,
} from './components/MarkdownBlockRenderer';

interface HybridMarkdownEditorProps {
  value: string;
  onChange: (next: string) => void;
  allNotes: NoteRecord[];
  knownTags?: string[];
  attachments: AttachmentRecord[];
  onAddAttachment: (input: {
    name: string;
    mimeType: string;
    size: number;
    dataBase64: string;
    extractedText?: string;
  }) => AttachmentRecord;
  onOpenWikilink: (targetTitle: string) => void;
  onCreateWikilinkNote: (title: string) => NoteRecord;
  onFilterTag?: (tag: string) => void;
  readingMeasure?: 'comfortable' | 'wide';
  flushPendingRef?: React.MutableRefObject<(() => string) | null>;
  peekPendingRef?: React.MutableRefObject<(() => string) | null>;
}

export function HybridMarkdownEditor({
  value,
  onChange,
  allNotes,
  knownTags = [],
  attachments,
  onAddAttachment,
  onOpenWikilink,
  onCreateWikilinkNote,
  onFilterTag,
  readingMeasure = 'comfortable',
  flushPendingRef,
  peekPendingRef,
}: HybridMarkdownEditorProps) {
  const [mode, setMode] = useState<'hybrid' | 'source'>('hybrid');
  const [editingBlockRange, setEditingBlockRange] =
    useState<EditingBlockRange | null>(null);
  const [quickAppendText, setQuickAppendText] = useState('');

  const { canUndo, canRedo, commit, undo, redo } = useEditorHistory(
    value,
    onChange,
  );

  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [wikiQuery, setWikiQuery] = useState<string | null>(null);
  const [tagQuery, setTagQuery] = useState<string | null>(null);
  const [activeField, setActiveField] = useState<'source' | 'append'>('source');

  const [listening, setListening] = useState(false);
  const [interimVoice, setInterimVoice] = useState('');
  const [editorError, setEditorError] = useState<string | null>(null);
  const latestValueRef = useRef(value);
  latestValueRef.current = value;
  const stopVoiceRef = useRef<(() => void) | null>(null);
  const sourceRef = useRef<HTMLTextAreaElement | null>(null);
  const appendRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      stopVoiceRef.current?.();
    };
  }, []);

  /**
   * Computes combined content non-destructively without closing inline blocks
   * or clearing the quick-append field (used for dirty-state checks).
   */
  const computeCombinedContent = (): string => {
    let next = value;
    if (editingBlockRange) {
      next = replaceLinesRange(
        next,
        editingBlockRange.startLine,
        editingBlockRange.endLine,
        editingBlockRange.draft,
      );
    }
    const pending = quickAppendText.trimEnd();
    if (pending) {
      next = next.trimEnd() ? `${next.trimEnd()}\n${pending}` : pending;
    }
    return next;
  };

  /**
   * Flushes BOTH any open inline block edit (`editingBlockRange`) AND any pending
   * `quickAppendText` so Save / mode switches never drop unapplied edits.
   */
  const flushAllPendingEdits = (): string => {
    const next = computeCombinedContent();
    if (editingBlockRange) {
      setEditingBlockRange(null);
    }
    if (quickAppendText.trimEnd()) {
      setQuickAppendText('');
    }
    if (next !== value) {
      commit(next, false);
    }
    return next;
  };

  useEffect(() => {
    if (flushPendingRef) {
      flushPendingRef.current = flushAllPendingEdits;
    }
    if (peekPendingRef) {
      peekPendingRef.current = computeCombinedContent;
    }
    return () => {
      if (flushPendingRef) flushPendingRef.current = null;
      if (peekPendingRef) peekPendingRef.current = null;
    };
  });

  const filteredSlashCommands = useMemo(() => {
    if (slashQuery === null) return [];
    const q = slashQuery.toLowerCase();
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.hint.toLowerCase().includes(q),
    );
  }, [slashQuery]);

  const filteredWikiNotes = useMemo(() => {
    if (wikiQuery === null) return [];
    const q = wikiQuery.toLowerCase();
    return allNotes
      .filter((n) => !n.deletedAt && n.title.toLowerCase().includes(q))
      .slice(0, 6);
  }, [wikiQuery, allNotes]);

  const filteredTags = useMemo(() => {
    if (tagQuery === null) return [];
    const q = tagQuery.toLowerCase();
    return knownTags.filter((t) => t.toLowerCase().includes(q)).slice(0, 6);
  }, [tagQuery, knownTags]);

  const detectTriggers = (
    text: string,
    cursorPos: number,
    field: 'source' | 'append',
  ) => {
    setActiveField(field);
    const beforeCursor = text.slice(0, cursorPos);

    const wikiMatch = beforeCursor.match(/\[\[([^[\]\n]*)$/);
    if (wikiMatch) {
      setWikiQuery(wikiMatch[1]);
      setSlashQuery(null);
      setTagQuery(null);
      return;
    }

    const slashMatch = beforeCursor.match(/(?:^|\n|\s)\/([a-z0-9-]*)$/i);
    if (slashMatch) {
      setSlashQuery(slashMatch[1]);
      setSlashIndex(0);
      setWikiQuery(null);
      setTagQuery(null);
      return;
    }

    const tagMatch = beforeCursor.match(/(?:^|\s)#([a-zA-Z0-9_/-]*)$/);
    if (tagMatch) {
      setTagQuery(tagMatch[1]);
      setSlashQuery(null);
      setWikiQuery(null);
      return;
    }

    setSlashQuery(null);
    setWikiQuery(null);
    setTagQuery(null);
  };

  const applyReplacement = (
    pattern: RegExp,
    replacement: string | ((substring: string) => string),
  ) => {
    const el = activeField === 'source' ? sourceRef.current : appendRef.current;
    const currentText = activeField === 'source' ? value : quickAppendText;
    const cursor = el?.selectionStart ?? currentText.length;
    const slice = currentText.slice(0, cursor);
    const before =
      typeof replacement === 'function'
        ? slice.replace(pattern, replacement)
        : slice.replace(pattern, replacement);
    const after = currentText.slice(cursor);
    const next = `${before}${after}`;
    if (activeField === 'source') commit(next, false);
    else setQuickAppendText(next);

    setSlashQuery(null);
    setWikiQuery(null);
    setTagQuery(null);
    setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    }, 10);
  };

  const insertSlashCommand = (cmd: SlashCommandItem) => {
    const resolvedText =
      cmd.id === 'date' ? getLocalIsoDate() : cmd.insertText;
    applyReplacement(/(?:^|\n|\s)\/[a-z0-9-]*$/i, (m) => {
      const lead = m.startsWith('\n') ? '\n' : m.startsWith(' ') ? ' ' : '';
      return `${lead}${resolvedText}`;
    });
  };

  const handleSlashKeyNavigation = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
  ): boolean => {
    if (slashQuery === null || filteredSlashCommands.length === 0) {
      return false;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSlashIndex((i) => (i + 1) % filteredSlashCommands.length);
      return true;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSlashIndex(
        (i) =>
          (i - 1 + filteredSlashCommands.length) % filteredSlashCommands.length,
      );
      return true;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      insertSlashCommand(filteredSlashCommands[slashIndex]);
      return true;
    }
    if (e.key === 'Escape') {
      setSlashQuery(null);
      return true;
    }
    return false;
  };

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setEditorError(null);
    const tokens: string[] = [];
    try {
      for (const file of list) {
        const ingested = await ingestAttachmentFile(file);
        const saved = onAddAttachment(ingested);
        tokens.push(`![[att:${saved.id}|${saved.name}]]`);
      }
      const snippet = tokens.join('\n');
      const next = value.trimEnd() ? `${value.trimEnd()}\n\n${snippet}` : snippet;
      commit(next, false);
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Unable to attach file.',
      );
    }
  };

  const handlePaste = async (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
    target: 'source' | 'append',
  ) => {
    if (e.clipboardData.files && e.clipboardData.files.length > 0) {
      e.preventDefault();
      await handleFiles(e.clipboardData.files);
      return;
    }
    const html = e.clipboardData.getData('text/html');
    const plain = e.clipboardData.getData('text/plain');
    if (html && html.trim()) {
      const md = htmlToMarkdown(html);
      if (md && md !== plain.trim()) {
        e.preventDefault();
        const el = target === 'source' ? sourceRef.current : appendRef.current;
        const current = target === 'source' ? value : quickAppendText;
        const start = el?.selectionStart ?? current.length;
        const end = el?.selectionEnd ?? current.length;
        const next = `${current.slice(0, start)}${md}${current.slice(end)}`;
        if (target === 'source') commit(next, false);
        else setQuickAppendText(next);
      }
    }
  };

  const handleVoiceToggle = () => {
    setEditorError(null);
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
        if (mode === 'source') {
          const cur = latestValueRef.current;
          commit(cur.trimEnd() ? `${cur.trimEnd()} ${text}` : text, false);
        } else {
          setQuickAppendText((prev) => (prev ? `${prev} ${text}` : text));
        }
      },
      onEnd: () => {
        setListening(false);
        setInterimVoice('');
      },
      onError: (msg) => {
        setListening(false);
        setInterimVoice('');
        setEditorError(msg);
      },
    });
  };

  const blocks = useMemo(() => parseMarkdownBlocks(value), [value]);
  const measureClass =
    readingMeasure === 'comfortable' ? 'max-w-[68ch] mx-auto w-full' : 'w-full';

  return (
    <div
      className="flex-1 flex flex-col overflow-hidden relative"
      onDragOver={(e) => e.preventDefault()}
      onDrop={async (e) => {
        e.preventDefault();
        if (e.dataTransfer.files.length > 0) {
          await handleFiles(e.dataTransfer.files);
        }
      }}
    >
      <EditorToolbar
        mode={mode}
        onToggleMode={() => {
          flushAllPendingEdits();
          setMode((m) => (m === 'hybrid' ? 'source' : 'hybrid'));
        }}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undo}
        onRedo={redo}
        listening={listening}
        onToggleVoice={handleVoiceToggle}
        fileInputRef={fileInputRef}
        onFilesSelected={(files) => void handleFiles(files)}
      />

      {editorError && (
        <div
          role="alert"
          className="mb-2 px-3.5 py-2 rounded-2xl bg-red-500/15 border border-red-400/30 text-xs text-red-200 flex items-center justify-between gap-2"
        >
          <span>{editorError}</span>
          <button
            type="button"
            onClick={() => setEditorError(null)}
            className="text-[11px] font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {listening && interimVoice && (
        <div
          role="status"
          className="mb-2 px-3.5 py-1.5 rounded-2xl glass-pill text-[11px] text-zinc-300 italic truncate"
        >
          Listening: {interimVoice}
        </div>
      )}

      <AutocompletePopup
        slashCommands={filteredSlashCommands}
        slashIndex={slashIndex}
        onSelectSlash={insertSlashCommand}
        wikiQuery={wikiQuery}
        wikiNotes={filteredWikiNotes}
        onSelectWikilink={(title, createIfMissing) => {
          if (createIfMissing) onCreateWikilinkNote(title);
          applyReplacement(/\[\[[^[\]\n]*$/, `[[${title}]]`);
        }}
        tags={filteredTags}
        onSelectTag={(tag) =>
          applyReplacement(/(?:^|\s)#[a-zA-Z0-9_/-]*$/, (m) => {
            const lead = m.startsWith(' ') ? ' ' : '';
            return `${lead}#${tag} `;
          })
        }
      />

      {mode === 'source' ? (
        <textarea
          ref={sourceRef}
          value={value}
          onChange={(e) => {
            commit(e.target.value, true);
            detectTriggers(
              e.target.value,
              e.target.selectionStart ?? e.target.value.length,
              'source',
            );
          }}
          onPaste={(e) => void handlePaste(e, 'source')}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
              e.preventDefault();
              if (e.shiftKey) redo();
              else undo();
              return;
            }
            handleSlashKeyNavigation(e);
          }}
          placeholder="Write Markdown, type / for blocks, [[ for links, # for tags..."
          className={`flex-1 bg-transparent text-sm text-zinc-200 placeholder:text-zinc-600 leading-relaxed resize-none focus:outline-none hide-scrollbar ${measureClass}`}
        />
      ) : (
        <div
          className={`flex-1 overflow-y-auto hide-scrollbar space-y-3 pb-6 ${measureClass}`}
        >
          <MarkdownBlockRenderer
            blocks={blocks}
            value={value}
            attachments={attachments}
            editingBlockRange={editingBlockRange}
            onSetEditingBlock={setEditingBlockRange}
            onCommit={commit}
            onOpenWikilink={onOpenWikilink}
            onFilterTag={onFilterTag}
          />

          <div className="pt-2">
            <textarea
              ref={appendRef}
              rows={blocks.length === 0 ? 6 : 2}
              value={quickAppendText}
              onChange={(e) => {
                const next = e.target.value;
                setQuickAppendText(next);
                detectTriggers(
                  next,
                  e.target.selectionStart ?? next.length,
                  'append',
                );
              }}
              onPaste={(e) => void handlePaste(e, 'append')}
              onKeyDown={(e) => {
                if (handleSlashKeyNavigation(e)) return;
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  quickAppendText.trim()
                ) {
                  const fenced = (quickAppendText.match(/```/g) ?? []).length;
                  const math = (quickAppendText.match(/\$\$/g) ?? []).length;
                  if (fenced % 2 === 0 && math % 2 === 0) {
                    e.preventDefault();
                    const trimmed = quickAppendText.trimEnd();
                    const next = value.trimEnd()
                      ? `${value.trimEnd()}\n${trimmed}`
                      : trimmed;
                    commit(next, false);
                    setQuickAppendText('');
                  }
                }
              }}
              placeholder={
                blocks.length === 0
                  ? 'Start writing... Type / for slash menu, [[ for links, # for tags'
                  : 'Write next block (/ for commands, Enter to render)...'
              }
              className="w-full bg-transparent text-sm text-zinc-200 placeholder:text-zinc-600 leading-relaxed resize-none focus:outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}
