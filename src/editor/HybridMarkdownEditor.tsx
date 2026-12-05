import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Code2,
  Copy,
  Eye,
  FileText,
  Heading1,
  Heading2,
  Info,
  Lightbulb,
  List,
  Mic,
  Paperclip,
  Plus,
  Redo2,
  Sigma,
  Table2,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { AttachmentRecord, NoteRecord } from '../types/lax';
import {
  parseMarkdownBlocks,
  replaceLinesRange,
  serializeTableToMarkdown,
} from './blockParser';
import {
  SUPPORTED_CODE_LANGUAGES,
  tokenizeCodeLine,
} from './syntaxHighlight';
import {
  extractInlineTags,
  htmlToMarkdown,
  toggleTaskLineInContent,
} from '../markdown/parsers';
import { ingestAttachmentFile } from '../utils/attachments';
import { isVoiceCaptureSupported, startVoiceCapture } from '../utils/voice';

interface SlashCommandItem {
  id: string;
  label: string;
  hint: string;
  insertText: string;
  icon: typeof Heading1;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'h1',
    label: 'Heading 1',
    hint: '# Large section title',
    insertText: '# ',
    icon: Heading1,
  },
  {
    id: 'h2',
    label: 'Heading 2',
    hint: '## Subsection title',
    insertText: '## ',
    icon: Heading2,
  },
  {
    id: 'task',
    label: 'Checklist Task',
    hint: '- [ ] Actionable item',
    insertText: '- [ ] ',
    icon: CheckSquare,
  },
  {
    id: 'list',
    label: 'Bullet List',
    hint: '- List item',
    insertText: '- ',
    icon: List,
  },
  {
    id: 'callout-info',
    label: 'Callout: Info',
    hint: '> [!info] Note block',
    insertText: '> [!info] Info\n> ',
    icon: Info,
  },
  {
    id: 'callout-warning',
    label: 'Callout: Warning',
    hint: '> [!warning] Alert block',
    insertText: '> [!warning] Warning\n> ',
    icon: AlertTriangle,
  },
  {
    id: 'callout-tip',
    label: 'Callout: Tip',
    hint: '> [!tip] Pro tip block',
    insertText: '> [!tip] Tip\n> ',
    icon: Lightbulb,
  },
  {
    id: 'code',
    label: 'Code Block',
    hint: '```typescript',
    insertText: '```typescript\n\n```',
    icon: Code2,
  },
  {
    id: 'table',
    label: 'Table',
    hint: 'Editable 2x2 table',
    insertText: '| Column 1 | Column 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |',
    icon: Table2,
  },
  {
    id: 'math',
    label: 'Math Block (LaTeX)',
    hint: '$$E = mc^2$$',
    insertText: '$$\nE = mc^2\n$$',
    icon: Sigma,
  },
  {
    id: 'date',
    label: "Today's Date",
    hint: 'YYYY-MM-DD',
    insertText: new Date().toISOString().slice(0, 10),
    icon: FileText,
  },
];

interface HybridMarkdownEditorProps {
  value: string;
  onChange: (next: string) => void;
  allNotes: NoteRecord[];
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
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);

  // Undo/Redo stacks
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  // Autocomplete / Slash state
  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [wikiQuery, setWikiQuery] = useState<string | null>(null);
  const [tagQuery, setTagQuery] = useState<string | null>(null);
  const [activeField, setActiveField] = useState<'source' | 'append'>('source');

  // Voice capture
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

  useEffect(() => {
    if (!flushPendingRef) return;
    flushPendingRef.current = () => {
      const pending = quickAppendText.trimEnd();
      if (!pending) return value;
      const merged = value.trimEnd() ? `${value.trimEnd()}\n${pending}` : pending;
      setQuickAppendText('');
      onChange(merged);
      return merged;
    };
    return () => {
      flushPendingRef.current = null;
    };
  }, [flushPendingRef, quickAppendText, value, onChange]);

  const commitChange = (nextValue: string) => {
    if (nextValue === value) return;
    setUndoStack((prev) => [...prev.slice(-49), value]);
    setRedoStack([]);
    onChange(nextValue);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, value]);
    onChange(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, value]);
    onChange(next);
  };

  const allKnownTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of allNotes) {
      for (const t of extractInlineTags(n.content)) {
        set.add(t);
      }
      if (n.category) set.add(n.category);
    }
    return Array.from(set).sort();
  }, [allNotes]);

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
    return allKnownTags.filter((t) => t.toLowerCase().includes(q)).slice(0, 6);
  }, [tagQuery, allKnownTags]);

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
    if (activeField === 'source') {
      commitChange(next);
    } else {
      setQuickAppendText(next);
    }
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
    if (createIfMissing) {
      onCreateWikilinkNote(title);
    }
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
    const insertedTokens: string[] = [];
    for (const file of list) {
      const ingested = await ingestAttachmentFile(file);
      const saved = onAddAttachment(ingested);
      insertedTokens.push(`![[att:${saved.id}|${saved.name}]]`);
    }
    const snippet = insertedTokens.join('\n');
    const next = value.trimEnd() ? `${value.trimEnd()}\n\n${snippet}` : snippet;
    commitChange(next);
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
        if (target === 'source') commitChange(next);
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
          commitChange(value.trimEnd() ? `${value.trimEnd()} ${text}` : text);
        } else {
          setQuickAppendText((prev) => (prev ? `${prev} ${text}` : text));
        }
      },
      onEnd: () => setListening(false),
      onError: () => setListening(false),
    });
  };

  const blocks = useMemo(() => parseMarkdownBlocks(value), [value]);

  const renderInline = (text: string): React.ReactNode[] => {
    const tokens: React.ReactNode[] = [];
    const regex =
      /(!\[\[att:([^|\]]+)\|([^\]]+)\]\]|\[\[([^[\]|]+?)(?:\|([^[\]]+?))?\]\]|\$([^$\n]+?)\$|\*\*([^*]+?)\*\*|\*([^*]+?)\*|`([^`]+?)`|~~([^~]+?)~~|(?:^|\s)(#[a-zA-Z][a-zA-Z0-9_/-]*))/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let key = 0;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        tokens.push(text.slice(lastIndex, match.index));
      }
      key += 1;
      if (match[2]) {
        // Embedded attachment ![[att:id|name]]
        const att = attachments.find((a) => a.id === match![2]);
        if (att && att.mimeType.startsWith('image/')) {
          tokens.push(
            <span key={key} className="block my-2">
              <img
                src={att.dataBase64}
                alt={att.name}
                className="max-h-56 rounded-2xl border border-white/10 object-contain"
              />
            </span>,
          );
        } else {
          tokens.push(
            <span
              key={key}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/10 text-xs text-zinc-200 mx-0.5"
            >
              <Paperclip className="w-3 h-3" />
              {match[3]}
            </span>,
          );
        }
      } else if (match[4]) {
        const target = match[4].trim();
        const label = match[5]?.trim() || target;
        tokens.push(
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenWikilink(target);
            }}
            className="text-[#A78BFA] hover:underline font-medium mx-0.5"
          >
            {label}
          </button>,
        );
      } else if (match[6]) {
        const html = katex.renderToString(match[6], { throwOnError: false });
        tokens.push(
          <span
            key={key}
            className="inline-block align-middle mx-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />,
        );
      } else if (match[7]) {
        tokens.push(
          <strong key={key} className="font-semibold text-white">
            {match[7]}
          </strong>,
        );
      } else if (match[8]) {
        tokens.push(
          <em key={key} className="italic text-zinc-200">
            {match[8]}
          </em>,
        );
      } else if (match[9]) {
        tokens.push(
          <code
            key={key}
            className="px-1.5 py-0.5 rounded bg-white/10 text-[#FF8C69] font-mono text-[12px]"
          >
            {match[9]}
          </code>,
        );
      } else if (match[10]) {
        tokens.push(
          <del key={key} className="line-through text-zinc-500">
            {match[10]}
          </del>,
        );
      } else if (match[11]) {
        const fullMatch = match[0];
        const leadSpace = fullMatch.startsWith(' ') ? ' ' : '';
        const tag = match[11].slice(1);
        tokens.push(
          <React.Fragment key={key}>
            {leadSpace}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFilterTag?.(tag);
              }}
              className="text-[#FF8C69] bg-[#FF8C69]/10 px-1.5 py-0.5 rounded-md text-xs hover:bg-[#FF8C69]/20"
            >
              #{tag}
            </button>
          </React.Fragment>,
        );
      }
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < text.length) {
      tokens.push(text.slice(lastIndex));
    }
    return tokens;
  };

  const handleAppendSubmit = () => {
    const trimmed = quickAppendText.trimEnd();
    if (!trimmed) return;
    const next = value.trimEnd() ? `${value.trimEnd()}\n${trimmed}` : trimmed;
    commitChange(next);
    setQuickAppendText('');
  };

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
      {/* Compact Editor Toolbar */}
      <div className="shrink-0 flex items-center justify-between gap-2 pb-3 mb-2 border-b border-white/10">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'hybrid' ? 'source' : 'hybrid'))}
            aria-label={mode === 'hybrid' ? 'Switch to Markdown source' : 'Switch to Live Hybrid preview'}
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
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="Undo"
            className="w-8 h-8 glass-pill rounded-full flex items-center justify-center text-zinc-300 disabled:opacity-30"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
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
              aria-label={listening ? 'Stop voice dictation' : 'Start voice dictation'}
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

      {/* Autocomplete / Slash Menus */}
      {slashQuery !== null && filteredSlashCommands.length > 0 && (
        <div
          role="listbox"
          aria-label="Slash commands"
          className="absolute left-0 right-0 bottom-20 z-30 glass-folder bg-zinc-950/95 rounded-2xl border border-white/15 p-1.5 max-h-56 overflow-y-auto shadow-2xl"
        >
          {filteredSlashCommands.map((cmd, idx) => {
            const Icon = cmd.icon;
            return (
              <button
                key={cmd.id}
                type="button"
                onClick={() => insertSlashCommand(cmd)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-xs ${
                  idx === slashIndex
                    ? 'bg-white/15 text-white'
                    : 'text-zinc-300 hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 text-[#FF8C69] shrink-0" />
                <div className="min-w-0">
                  <div className="font-medium truncate">{cmd.label}</div>
                  <div className="text-[10px] text-zinc-500 truncate">
                    {cmd.hint}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {wikiQuery !== null && (
        <div
          role="listbox"
          aria-label="Wikilink suggestions"
          className="absolute left-0 right-0 bottom-20 z-30 glass-folder bg-zinc-950/95 rounded-2xl border border-white/15 p-1.5 max-h-52 overflow-y-auto shadow-2xl"
        >
          {filteredWikiNotes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => insertWikilink(n.title)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs text-zinc-200 hover:bg-white/10"
            >
              <span className="truncate font-medium">{n.title}</span>
              <span className="text-[10px] text-zinc-500">Link note</span>
            </button>
          ))}
          {wikiQuery.trim() &&
            !filteredWikiNotes.some(
              (n) => n.title.toLowerCase() === wikiQuery.trim().toLowerCase(),
            ) && (
              <button
                type="button"
                onClick={() => insertWikilink(wikiQuery.trim(), true)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs text-[#A78BFA] hover:bg-white/10"
              >
                <Plus className="w-3.5 h-3.5" />
                Create &ldquo;{wikiQuery.trim()}&rdquo;
              </button>
            )}
        </div>
      )}

      {tagQuery !== null && filteredTags.length > 0 && (
        <div
          role="listbox"
          aria-label="Tag suggestions"
          className="absolute left-0 right-0 bottom-20 z-30 glass-folder bg-zinc-950/95 rounded-2xl border border-white/15 p-1.5 max-h-44 overflow-y-auto shadow-2xl"
        >
          {filteredTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => insertTag(tag)}
              className="w-full px-3 py-2 rounded-xl text-left text-xs text-[#FF8C69] hover:bg-white/10"
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {mode === 'source' ? (
        <textarea
          ref={sourceRef}
          value={value}
          onChange={(e) => {
            commitChange(e.target.value);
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
              if (e.shiftKey) handleRedo();
              else handleUndo();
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
                        commitChange(next);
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
                    {renderInline(block.text)}
                  </div>
                );
              }
              case 'checklist':
                return (
                  <div
                    key={`${block.startLine}-${bIdx}`}
                    className="space-y-1.5"
                  >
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
                            commitChange(
                              toggleTaskLineInContent(
                                value,
                                item.lineIndex,
                                !item.checked,
                              ),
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
                          {renderInline(item.text)}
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
                      <li key={idx}>{renderInline(it)}</li>
                    ))}
                  </Tag>
                );
              }
              case 'code':
                return (
                  <div
                    key={`${block.startLine}-${bIdx}`}
                    className="rounded-2xl bg-zinc-950 border border-white/10 overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-white/5">
                      <select
                        value={block.language}
                        aria-label="Code language"
                        onChange={(e) => {
                          const nextBlock = `\`\`\`${e.target.value}\n${block.code}\n\`\`\``;
                          commitChange(
                            replaceLinesRange(
                              value,
                              block.startLine,
                              block.endLine,
                              nextBlock,
                            ),
                          );
                        }}
                        className="bg-transparent text-[11px] text-zinc-300 focus:outline-none"
                      >
                        {SUPPORTED_CODE_LANGUAGES.map((lang) => (
                          <option
                            key={lang}
                            value={lang}
                            className="bg-zinc-900"
                          >
                            {lang}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(block.code);
                          setCopiedCodeIdx(bIdx);
                          setTimeout(() => setCopiedCodeIdx(null), 1500);
                        }}
                        className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white"
                      >
                        {copiedCodeIdx === bIdx ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre
                      onClick={startEditBlock}
                      className="p-3 overflow-x-auto text-xs font-mono leading-relaxed cursor-text"
                    >
                      {block.code.split('\n').map((line, lIdx) => (
                        <div key={lIdx}>
                          {tokenizeCodeLine(line).map((tok, tIdx) => {
                            const color =
                              tok.type === 'keyword'
                                ? 'text-[#A78BFA]'
                                : tok.type === 'string'
                                  ? 'text-emerald-300'
                                  : tok.type === 'comment'
                                    ? 'text-zinc-500 italic'
                                    : tok.type === 'number'
                                      ? 'text-[#FF8C69]'
                                      : 'text-zinc-200';
                            return (
                              <span key={tIdx} className={color}>
                                {tok.value}
                              </span>
                            );
                          })}
                        </div>
                      ))}
                    </pre>
                  </div>
                );
              case 'math': {
                const html = katex.renderToString(block.expr, {
                  displayMode: true,
                  throwOnError: false,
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
                        {renderInline(block.body)}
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
                    {renderInline(block.text)}
                  </blockquote>
                );
              case 'table':
                return (
                  <div
                    key={`${block.startLine}-${bIdx}`}
                    className="rounded-2xl border border-white/10 overflow-x-auto bg-white/[0.03]"
                  >
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/10 bg-white/5">
                          {block.headers.map((h, cIdx) => (
                            <th key={cIdx} className="p-2 font-semibold">
                              <input
                                type="text"
                                value={h}
                                aria-label={`Header ${cIdx + 1}`}
                                onChange={(e) => {
                                  const nextHeaders = [...block.headers];
                                  nextHeaders[cIdx] = e.target.value;
                                  const nextMd = serializeTableToMarkdown(
                                    nextHeaders,
                                    block.rows,
                                  );
                                  commitChange(
                                    replaceLinesRange(
                                      value,
                                      block.startLine,
                                      block.endLine,
                                      nextMd,
                                    ),
                                  );
                                }}
                                className="w-full bg-transparent text-white focus:outline-none"
                              />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {block.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className="border-b border-white/5 last:border-none"
                          >
                            {block.headers.map((_, cIdx) => (
                              <td key={cIdx} className="p-2">
                                <input
                                  type="text"
                                  value={row[cIdx] ?? ''}
                                  aria-label={`Row ${rIdx + 1} Col ${cIdx + 1}`}
                                  onChange={(e) => {
                                    const nextRows = block.rows.map((r) => [
                                      ...r,
                                    ]);
                                    nextRows[rIdx][cIdx] = e.target.value;
                                    const nextMd = serializeTableToMarkdown(
                                      block.headers,
                                      nextRows,
                                    );
                                    commitChange(
                                      replaceLinesRange(
                                        value,
                                        block.startLine,
                                        block.endLine,
                                        nextMd,
                                      ),
                                    );
                                  }}
                                  className="w-full bg-transparent text-zinc-200 focus:outline-none"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="flex items-center gap-2 px-2.5 py-1.5 border-t border-white/10 text-[10px] text-zinc-400">
                      <button
                        type="button"
                        onClick={() => {
                          const nextRows = [
                            ...block.rows,
                            block.headers.map(() => ''),
                          ];
                          commitChange(
                            replaceLinesRange(
                              value,
                              block.startLine,
                              block.endLine,
                              serializeTableToMarkdown(block.headers, nextRows),
                            ),
                          );
                        }}
                        className="hover:text-white"
                      >
                        + Row
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextHeaders = [
                            ...block.headers,
                            `Col ${block.headers.length + 1}`,
                          ];
                          const nextRows = block.rows.map((r) => [...r, '']);
                          commitChange(
                            replaceLinesRange(
                              value,
                              block.startLine,
                              block.endLine,
                              serializeTableToMarkdown(nextHeaders, nextRows),
                            ),
                          );
                        }}
                        className="hover:text-white"
                      >
                        + Col
                      </button>
                      {block.rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextRows = block.rows.slice(0, -1);
                            commitChange(
                              replaceLinesRange(
                                value,
                                block.startLine,
                                block.endLine,
                                serializeTableToMarkdown(
                                  block.headers,
                                  nextRows,
                                ),
                              ),
                            );
                          }}
                          className="hover:text-red-300 inline-flex items-center gap-0.5"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                          Row
                        </button>
                      )}
                    </div>
                  </div>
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
                    {renderInline(block.text)}
                  </p>
                );
            }
          })}

          {/* Continuous Live Block Input */}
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
                if (e.key === 'Enter' && !e.shiftKey && quickAppendText.trim()) {
                  // Auto-commit block on Enter unless inside unfinished fenced code/math
                  const fencedCount = (quickAppendText.match(/```/g) ?? []).length;
                  const mathCount = (quickAppendText.match(/\$\$/g) ?? []).length;
                  if (fencedCount % 2 === 0 && mathCount % 2 === 0) {
                    e.preventDefault();
                    handleAppendSubmit();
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
            {quickAppendText.trim() && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAppendSubmit}
                  className="px-3 py-1 glass-pill rounded-full text-[11px] text-zinc-300 hover:text-white"
                >
                  Add Block
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
