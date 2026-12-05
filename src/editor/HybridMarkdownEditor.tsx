import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  AlertTriangle,
  Check,
  Code2,
  Eye,
  Info,
  Lightbulb,
  Mic,
  Paperclip,
  Redo2,
  Undo2,
} from 'lucide-react';
import type { AttachmentRecord, NoteRecord } from '../types/lax';
import { parseMarkdownBlocks, replaceLinesRange } from './blockParser';
import { htmlToMarkdown, toggleTaskLineInContent } from '../markdown/parsers';
import { ingestAttachmentFile } from '../utils/attachments';
import { isVoiceCaptureSupported, startVoiceCapture } from '../utils/voice';
import { useEditorHistory } from './hooks/useEditorHistory';
import { InlineMarkdown } from './components/InlineMarkdown';
import { CodeBlockView } from './components/CodeBlockView';
import { TableBlockView } from './components/TableBlockView';
import {
  AutocompletePopup,
  SLASH_COMMANDS,
  type SlashCommandItem,
} from './components/AutocompletePopup';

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
}: HybridMarkdownEditorProps) {
  const [mode, setMode] = useState<'hybrid' | 'source'>('hybrid');
  const [editingBlockRange, setEditingBlockRange] = useState<{
    startLine: number;
    endLine: number;
    draft: string;
  } | null>(null);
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
   * Flushes BOTH any open inline block edit (`editingBlockRange`) AND any pending
   * `quickAppendText` so Save / mode switches never drop unapplied edits.
   */
  const flushAllPendingEdits = (): string => {
    let next = value;
    if (editingBlockRange) {
      next = replaceLinesRange(
        next,
        editingBlockRange.startLine,
        editingBlockRange.endLine,
        editingBlockRange.draft,
      );
      setEditingBlockRange(null);
    }
    const pending = quickAppendText.trimEnd();
    if (pending) {
      next = next.trimEnd() ? `${next.trimEnd()}\n${pending}` : pending;
      setQuickAppendText('');
    }
    if (next !== value) {
      commit(next, false);
    }
    return next;
  };

  useEffect(() => {
    if (!flushPendingRef) return;
    flushPendingRef.current = flushAllPendingEdits;
    return () => {
      flushPendingRef.current = null;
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
    applyReplacement(/(?:^|\n|\s)\/[a-z0-9-]*$/i, (m) => {
      const lead = m.startsWith('\n') ? '\n' : m.startsWith(' ') ? ' ' : '';
      return `${lead}${cmd.insertText}`;
    });
  };

  const insertWikilink = (title: string, createIfMissing = false) => {
    if (createIfMissing) onCreateWikilinkNote(title);
    applyReplacement(/\[\[[^[\]\n]*$/, `[[${title}]]`);
  };

  const insertTag = (tag: string) => {
    applyReplacement(/(?:^|\s)#[a-zA-Z0-9_/-]*$/, (m) => {
      const lead = m.startsWith(' ') ? ' ' : '';
      return `${lead}#${tag} `;
    });
  };

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    const tokens: string[] = [];
    for (const file of list) {
      const ingested = await ingestAttachmentFile(file);
      const saved = onAddAttachment(ingested);
      tokens.push(`![[att:${saved.id}|${saved.name}]]`);
    }
    const snippet = tokens.join('\n');
    const next = value.trimEnd() ? `${value.trimEnd()}\n\n${snippet}` : snippet;
    commit(next, false);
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
    if (listening) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
      return;
    }
    setListening(true);
    stopVoiceRef.current = startVoiceCapture({
      onTranscript: (text) => {
        if (mode === 'source') {
          commit(value.trimEnd() ? `${value.trimEnd()} ${text}` : text, false);
        } else {
          setQuickAppendText((prev) => (prev ? `${prev} ${text}` : text));
        }
      },
      onEnd: () => setListening(false),
      onError: () => setListening(false),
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
      <div className="shrink-0 flex items-center justify-between gap-2 pb-3 mb-2 border-b border-white/10">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              flushAllPendingEdits();
              setMode((m) => (m === 'hybrid' ? 'source' : 'hybrid'));
            }}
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
            onClick={undo}
            disabled={!canUndo}
            aria-label="Undo"
            className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-zinc-300 disabled:opacity-30"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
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
              onClick={handleVoiceToggle}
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
              if (e.target.files) void handleFiles(e.target.files);
              e.target.value = '';
            }}
            className="sr-only"
          />
        </div>
      </div>

      <AutocompletePopup
        slashCommands={filteredSlashCommands}
        slashIndex={slashIndex}
        onSelectSlash={insertSlashCommand}
        wikiQuery={wikiQuery}
        wikiNotes={filteredWikiNotes}
        onSelectWikilink={insertWikilink}
        tags={filteredTags}
        onSelectTag={insertTag}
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
            if (slashQuery !== null && filteredSlashCommands.length > 0) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSlashIndex((i) => (i + 1) % filteredSlashCommands.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSlashIndex(
                  (i) =>
                    (i - 1 + filteredSlashCommands.length) %
                    filteredSlashCommands.length,
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                insertSlashCommand(filteredSlashCommands[slashIndex]);
              } else if (e.key === 'Escape') {
                setSlashQuery(null);
              }
            }
          }}
          placeholder="Write Markdown, type / for blocks, [[ for links, # for tags..."
          className={`flex-1 bg-transparent text-sm text-zinc-200 placeholder:text-zinc-600 leading-relaxed resize-none focus:outline-none hide-scrollbar ${measureClass}`}
        />
      ) : (
        <div
          className={`flex-1 overflow-y-auto hide-scrollbar space-y-3 pb-6 ${measureClass}`}
        >
          {blocks.map((block, bIdx) => {
            const isEditingThis =
              editingBlockRange &&
              editingBlockRange.startLine === block.startLine &&
              editingBlockRange.endLine === block.endLine;

            if (isEditingThis) {
              return (
                <div
                  key={`${block.startLine}-${bIdx}`}
                  className="glass-pill rounded-2xl p-3 space-y-2"
                >
                  <textarea
                    rows={Math.max(2, editingBlockRange.draft.split('\n').length)}
                    value={editingBlockRange.draft}
                    onChange={(e) =>
                      setEditingBlockRange({
                        ...editingBlockRange,
                        draft: e.target.value,
                      })
                    }
                    autoFocus
                    className="w-full bg-transparent text-sm text-white focus:outline-none resize-y"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingBlockRange(null)}
                      className="px-3 py-1 rounded-full text-[11px] text-zinc-400"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = replaceLinesRange(
                          value,
                          editingBlockRange.startLine,
                          editingBlockRange.endLine,
                          editingBlockRange.draft,
                        );
                        commit(next, false);
                        setEditingBlockRange(null);
                      }}
                      className="px-3 py-1 rounded-full nav-pill-orange text-black text-[11px] font-semibold"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              );
            }

            const startEditBlock = () => {
              const raw = value
                .replace(/\r\n/g, '\n')
                .split('\n')
                .slice(block.startLine, block.endLine + 1)
                .join('\n');
              setEditingBlockRange({
                startLine: block.startLine,
                endLine: block.endLine,
                draft: raw,
              });
            };

            const renderInlineNode = (t: string) => (
              <InlineMarkdown
                text={t}
                attachments={attachments}
                onOpenWikilink={onOpenWikilink}
                onFilterTag={onFilterTag}
              />
            );

            switch (block.type) {
              case 'heading': {
                const cls =
                  block.level === 1
                    ? 'text-xl font-bold text-white'
                    : block.level === 2
                      ? 'text-lg font-semibold text-white'
                      : 'text-base font-semibold text-zinc-100';
                return (
                  <div
                    key={`${block.startLine}-${bIdx}`}
                    onClick={startEditBlock}
                    className={`${cls} cursor-text`}
                  >
                    {renderInlineNode(block.text)}
                  </div>
                );
              }
              case 'checklist':
                return (
                  <div key={`${block.startLine}-${bIdx}`} className="space-y-1.5">
                    {block.items.map((item) => (
                      <div
                        key={item.lineIndex}
                        className="flex items-start gap-2.5 text-sm"
                      >
                        <button
                          type="button"
                          aria-label={
                            item.checked
                              ? `Uncheck ${item.text}`
                              : `Check ${item.text}`
                          }
                          onClick={() =>
                            commit(
                              toggleTaskLineInContent(
                                value,
                                item.lineIndex,
                                !item.checked,
                              ),
                              false,
                            )
                          }
                          className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            item.checked
                              ? 'bg-[#FF6B4A] border-[#FF6B4A] text-black'
                              : 'border-white/30 bg-white/5'
                          }`}
                        >
                          {item.checked && <Check className="w-3 h-3" />}
                        </button>
                        <span
                          onClick={startEditBlock}
                          className={`flex-1 cursor-text ${
                            item.checked
                              ? 'line-through text-zinc-500'
                              : 'text-zinc-200'
                          }`}
                        >
                          {renderInlineNode(item.text)}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              case 'list': {
                const Tag = block.ordered ? 'ol' : 'ul';
                return (
                  <Tag
                    key={`${block.startLine}-${bIdx}`}
                    onClick={startEditBlock}
                    className={`pl-5 space-y-1 text-sm text-zinc-200 cursor-text ${
                      block.ordered ? 'list-decimal' : 'list-disc'
                    }`}
                  >
                    {block.items.map((it, idx) => (
                      <li key={idx}>{renderInlineNode(it)}</li>
                    ))}
                  </Tag>
                );
              }
              case 'code':
                return (
                  <CodeBlockView
                    key={`${block.startLine}-${bIdx}`}
                    language={block.language}
                    code={block.code}
                    onEditBlock={startEditBlock}
                    onChangeLanguage={(nextLang) =>
                      commit(
                        replaceLinesRange(
                          value,
                          block.startLine,
                          block.endLine,
                          `\`\`\`${nextLang}\n${block.code}\n\`\`\``,
                        ),
                        false,
                      )
                    }
                  />
                );
              case 'math': {
                const html = katex.renderToString(block.expr, {
                  displayMode: true,
                  throwOnError: false,
                  trust: false,
                });
                return (
                  <div
                    key={`${block.startLine}-${bIdx}`}
                    onClick={startEditBlock}
                    className="glass-pill rounded-2xl p-3 overflow-x-auto text-center cursor-text"
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                );
              }
              case 'callout': {
                const styles =
                  block.variant === 'warning'
                    ? 'border-amber-400/30 bg-amber-500/10 text-amber-100'
                    : block.variant === 'tip'
                      ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100'
                      : 'border-sky-400/30 bg-sky-500/10 text-sky-100';
                const Icon =
                  block.variant === 'warning'
                    ? AlertTriangle
                    : block.variant === 'tip'
                      ? Lightbulb
                      : Info;
                return (
                  <div
                    key={`${block.startLine}-${bIdx}`}
                    onClick={startEditBlock}
                    className={`rounded-2xl border p-3.5 space-y-1 cursor-text ${styles}`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Icon className="w-4 h-4" />
                      {block.title}
                    </div>
                    {block.body && (
                      <p className="text-xs opacity-90 whitespace-pre-wrap">
                        {renderInlineNode(block.body)}
                      </p>
                    )}
                  </div>
                );
              }
              case 'blockquote':
                return (
                  <blockquote
                    key={`${block.startLine}-${bIdx}`}
                    onClick={startEditBlock}
                    className="border-l-2 border-[#A78BFA] pl-3.5 py-1 text-sm text-zinc-300 italic cursor-text"
                  >
                    {renderInlineNode(block.text)}
                  </blockquote>
                );
              case 'table':
                return (
                  <TableBlockView
                    key={`${block.startLine}-${bIdx}`}
                    headers={block.headers}
                    rows={block.rows}
                    onUpdateTableMarkdown={(nextMd) =>
                      commit(
                        replaceLinesRange(
                          value,
                          block.startLine,
                          block.endLine,
                          nextMd,
                        ),
                        false,
                      )
                    }
                  />
                );
              case 'hr':
                return (
                  <hr
                    key={`${block.startLine}-${bIdx}`}
                    className="border-white/10 my-2"
                  />
                );
              case 'paragraph':
                return (
                  <p
                    key={`${block.startLine}-${bIdx}`}
                    onClick={startEditBlock}
                    className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap cursor-text"
                  >
                    {renderInlineNode(block.text)}
                  </p>
                );
            }
          })}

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
                if (slashQuery !== null && filteredSlashCommands.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSlashIndex(
                      (i) => (i + 1) % filteredSlashCommands.length,
                    );
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSlashIndex(
                      (i) =>
                        (i - 1 + filteredSlashCommands.length) %
                        filteredSlashCommands.length,
                    );
                    return;
                  }
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    insertSlashCommand(filteredSlashCommands[slashIndex]);
                    return;
                  }
                }
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  quickAppendText.trim()
                ) {
                  const fencedCount = (quickAppendText.match(/```/g) ?? [])
                    .length;
                  const mathCount = (quickAppendText.match(/\$\$/g) ?? [])
                    .length;
                  if (fencedCount % 2 === 0 && mathCount % 2 === 0) {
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
