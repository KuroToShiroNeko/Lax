import katex from 'katex';
import { AlertTriangle, Check, Info, Lightbulb } from 'lucide-react';
import type { AttachmentRecord } from '../../types/lax';
import type { MarkdownBlock } from '../blockParser';
import { replaceLinesRange } from '../blockParser';
import { toggleTaskLineInContent } from '../../markdown/parsers';
import { CodeBlockView } from './CodeBlockView';
import { InlineMarkdown } from './InlineMarkdown';
import { TableBlockView } from './TableBlockView';

export interface EditingBlockRange {
  startLine: number;
  endLine: number;
  draft: string;
}

interface MarkdownBlockRendererProps {
  blocks: MarkdownBlock[];
  value: string;
  attachments: AttachmentRecord[];
  editingBlockRange: EditingBlockRange | null;
  onSetEditingBlock: (range: EditingBlockRange | null) => void;
  onCommit: (nextValue: string, coalesce: boolean) => void;
  onOpenWikilink: (targetTitle: string) => void;
  onFilterTag?: (tag: string) => void;
}

export function MarkdownBlockRenderer({
  blocks,
  value,
  attachments,
  editingBlockRange,
  onSetEditingBlock,
  onCommit,
  onOpenWikilink,
  onFilterTag,
}: MarkdownBlockRendererProps) {
  const renderInline = (text: string) => (
    <InlineMarkdown
      text={text}
      attachments={attachments}
      onOpenWikilink={onOpenWikilink}
      onFilterTag={onFilterTag}
    />
  );

  return (
    <>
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
                  onSetEditingBlock({
                    ...editingBlockRange,
                    draft: e.target.value,
                  })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    onSetEditingBlock(null);
                  } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    const next = replaceLinesRange(
                      value,
                      editingBlockRange.startLine,
                      editingBlockRange.endLine,
                      editingBlockRange.draft,
                    );
                    onCommit(next, false);
                    onSetEditingBlock(null);
                  }
                }}
                autoFocus
                className="w-full bg-transparent text-sm text-white focus:outline-none resize-y"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onSetEditingBlock(null)}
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
                    onCommit(next, false);
                    onSetEditingBlock(null);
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
          onSetEditingBlock({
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
                        onCommit(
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
              <CodeBlockView
                key={`${block.startLine}-${bIdx}`}
                language={block.language}
                code={block.code}
                onEditBlock={startEditBlock}
                onChangeLanguage={(nextLang) =>
                  onCommit(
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
              <TableBlockView
                key={`${block.startLine}-${bIdx}`}
                headers={block.headers}
                rows={block.rows}
                onUpdateTableMarkdown={(nextMd) =>
                  onCommit(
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
                {renderInline(block.text)}
              </p>
            );
        }
      })}
    </>
  );
}
