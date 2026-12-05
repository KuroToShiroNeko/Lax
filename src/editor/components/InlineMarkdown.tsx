import React from 'react';
import katex from 'katex';
import { Paperclip } from 'lucide-react';
import type { AttachmentRecord } from '../../types/lax';

export function isSafeHref(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

interface InlineMarkdownProps {
  text: string;
  attachments: AttachmentRecord[];
  onOpenWikilink: (targetTitle: string) => void;
  onFilterTag?: (tag: string) => void;
}

export function InlineMarkdown({
  text,
  attachments,
  onOpenWikilink,
  onFilterTag,
}: InlineMarkdownProps) {
  const tokens: React.ReactNode[] = [];
  const regex =
    /(\\\$|!\[\[att:([^|\]]+)\|([^\]]+)\]\]|\[\[([^[\]|]+?)(?:\|([^[\]]+?))?\]\]|\[([^[\]\n]+?)\]\(([^)\s]+)\)|(?<!\\)\$(?!\s)((?:\\\$|[^$\n])+?(?<!\s))(?<!\\)\$(?!\d)|\*\*([^*]+?)\*\*|\*([^*]+?)\*|`([^`]+?)`|~~([^~]+?)~~|(?:^|\s)(#[a-zA-Z][a-zA-Z0-9_/-]*))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    key += 1;

    if (match[2]) {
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
    } else if (match[6] && match[7]) {
      const label = match[6];
      const href = match[7].trim();
      if (isSafeHref(href)) {
        tokens.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-sky-400 underline hover:text-sky-300"
          >
            {label}
          </a>,
        );
      } else {
        tokens.push(
          <span key={key} className="text-zinc-400">
            {label}
          </span>,
        );
      }
    } else if (match[8]) {
      const html = katex.renderToString(match[8], {
        throwOnError: false,
        trust: false,
      });
      tokens.push(
        <span
          key={key}
          className="inline-block align-middle mx-0.5"
          dangerouslySetInnerHTML={{ __html: html }}
        />,
      );
    } else if (match[9]) {
      tokens.push(
        <strong key={key} className="font-semibold text-white">
          {match[9]}
        </strong>,
      );
    } else if (match[10]) {
      tokens.push(
        <em key={key} className="italic text-zinc-200">
          {match[10]}
        </em>,
      );
    } else if (match[11]) {
      tokens.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-white/10 text-[#FF8C69] font-mono text-[12px]"
        >
          {match[11]}
        </code>,
      );
    } else if (match[12]) {
      tokens.push(
        <del key={key} className="line-through text-zinc-500">
          {match[12]}
        </del>,
      );
    } else if (match[13]) {
      const fullMatch = match[0];
      const leadSpace = fullMatch.startsWith(' ') ? ' ' : '';
      const tag = match[13].slice(1);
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
    } else if (match[0] === '\\$') {
      tokens.push('$');
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return <>{tokens}</>;
}
