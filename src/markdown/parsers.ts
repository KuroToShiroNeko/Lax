import type { NoteRecord } from '../types/lax';
import { getLocalIsoDate } from '../utils/time';

export interface ParsedWikilink {
  raw: string;
  target: string;
  alias: string | null;
  index: number;
}

export interface BacklinkMatch {
  sourceNote: NoteRecord;
  lineNumber: number;
  snippet: string;
}

export interface UnlinkedMentionMatch {
  sourceNote: NoteRecord;
  lineNumber: number;
  snippet: string;
}

export type TaskPriority = 'high' | 'med' | 'low' | null;

export interface ParsedTaskItem {
  id: string;
  noteId: string;
  noteTitle: string;
  lineIndex: number;
  rawLine: string;
  text: string;
  checked: boolean;
  dueDate: string | null;
  priority: TaskPriority;
  completedAt: string | null;
  tags: string[];
}

export interface TagTreeNode {
  segment: string;
  fullPath: string;
  directCount: number;
  totalCount: number;
  children: TagTreeNode[];
}

function stripCodeBlocks(content: string): string {
  return content
    .replace(/```[\s\S]*?(?:```|$)/g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/`[^`\n]*`/g, (span) => ' '.repeat(span.length));
}

export function extractInlineTags(content: string): string[] {
  const cleaned = stripCodeBlocks(content);
  const found = new Set<string>();
  const regex = /(?:^|\s)#([a-zA-Z][a-zA-Z0-9_/-]*)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const normalized = match[1].replace(/\/+$/, '');
    if (normalized) found.add(normalized);
  }
  return Array.from(found);
}

export function getAllNoteTags(note: NoteRecord): string[] {
  const set = new Set<string>();
  if (note.category.trim()) {
    set.add(note.category.trim().replace(/^#/, ''));
  }
  const propTags = note.properties?.Tags;
  if (Array.isArray(propTags)) {
    for (const t of propTags) {
      if (t.trim()) set.add(t.trim().replace(/^#/, ''));
    }
  }
  for (const tag of extractInlineTags(note.content)) {
    set.add(tag);
  }
  return Array.from(set);
}

export function buildNestedTagTree(notes: NoteRecord[]): TagTreeNode[] {
  interface MutableNode {
    segment: string;
    fullPath: string;
    directNoteIds: Set<string>;
    allNoteIds: Set<string>;
    children: Map<string, MutableNode>;
  }

  const roots = new Map<string, MutableNode>();

  for (const note of notes) {
    if (note.deletedAt) continue;
    const tags = getAllNoteTags(note);
    for (const fullTag of tags) {
      const segments = fullTag.split('/').filter(Boolean);
      let currentMap = roots;
      let prefix = '';
      for (let i = 0; i < segments.length; i += 1) {
        const seg = segments[i];
        prefix = prefix ? `${prefix}/${seg}` : seg;
        let node = currentMap.get(seg);
        if (!node) {
          node = {
            segment: seg,
            fullPath: prefix,
            directNoteIds: new Set<string>(),
            allNoteIds: new Set<string>(),
            children: new Map(),
          };
          currentMap.set(seg, node);
        }
        node.allNoteIds.add(note.id);
        if (i === segments.length - 1) {
          node.directNoteIds.add(note.id);
        }
        currentMap = node.children;
      }
    }
  }

  const toImmutable = (map: Map<string, MutableNode>): TagTreeNode[] =>
    Array.from(map.values())
      .sort((a, b) => a.segment.localeCompare(b.segment))
      .map((n) => ({
        segment: n.segment,
        fullPath: n.fullPath,
        directCount: n.directNoteIds.size,
        totalCount: n.allNoteIds.size,
        children: toImmutable(n.children),
      }));

  return toImmutable(roots);
}

export function extractWikilinks(content: string): ParsedWikilink[] {
  const cleaned = stripCodeBlocks(content);
  const results: ParsedWikilink[] = [];
  const regex = /\[\[([^[\]|]+?)(?:\|([^[\]]+?))?\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const target = match[1].trim();
    if (!target) continue;
    results.push({
      raw: match[0],
      target,
      alias: match[2]?.trim() || null,
      index: match.index,
    });
  }
  return results;
}

export function extractBacklinks(
  targetNote: NoteRecord,
  allNotes: NoteRecord[],
): BacklinkMatch[] {
  const targetTitleLower = targetNote.title.trim().toLowerCase();
  const matches: BacklinkMatch[] = [];

  for (const note of allNotes) {
    if (note.deletedAt || note.id === targetNote.id) continue;
    const lines = note.content.split('\n');
    lines.forEach((line, idx) => {
      const links = extractWikilinks(line);
      const hits = links.some(
        (l) =>
          l.target.toLowerCase() === targetTitleLower ||
          l.target === targetNote.id,
      );
      if (hits) {
        matches.push({
          sourceNote: note,
          lineNumber: idx + 1,
          snippet: line.trim() || note.title,
        });
      }
    });
  }

  return matches;
}

export function extractUnlinkedMentions(
  targetNote: NoteRecord,
  allNotes: NoteRecord[],
): UnlinkedMentionMatch[] {
  const title = targetNote.title.trim();
  if (title.length < 3) return [];
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const titleRegex = new RegExp(`\\b${escaped}\\b`, 'i');
  const matches: UnlinkedMentionMatch[] = [];

  for (const note of allNotes) {
    if (note.deletedAt || note.id === targetNote.id) continue;
    const rawLines = note.content.split('\n');
    const cleanLines = stripCodeBlocks(note.content).split('\n');
    for (let idx = 0; idx < cleanLines.length; idx += 1) {
      const line = cleanLines[idx];
      const withoutLinks = line.replace(/\[\[[^\]]+\]\]/g, ' ');
      if (titleRegex.test(withoutLinks)) {
        matches.push({
          sourceNote: note,
          lineNumber: idx + 1,
          snippet: (rawLines[idx] ?? line).trim(),
        });
        break;
      }
    }
  }

  return matches;
}

export function linkUnlinkedMentionInContent(
  content: string,
  title: string,
): string {
  const escaped = title.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escaped) return content;
  const codeSplitter = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g;
  const linkRegex = new RegExp(`(\\[\\[[^\\]]+\\]\\])|\\b(${escaped})\\b`, 'gi');
  return content
    .split(codeSplitter)
    .map((segment, idx) =>
      idx % 2 === 1
        ? segment
        : segment.replace(linkRegex, (_full, existingLink, matchedTitle) => {
            if (existingLink) return existingLink;
            return `[[${matchedTitle}]]`;
          }),
    )
    .join('');
}

export function extractTasksFromNote(note: NoteRecord): ParsedTaskItem[] {
  if (note.deletedAt) return [];
  const tasks: ParsedTaskItem[] = [];
  const rawLines = note.content.split('\n');
  const cleanLines = stripCodeBlocks(note.content).split('\n');

  cleanLines.forEach((cleanLine, lineIndex) => {
    const match = cleanLine.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (!match) return;
    const line = rawLines[lineIndex] ?? cleanLine;
    const rawMatch = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (!rawMatch) return;
    const checked = rawMatch[1].toLowerCase() === 'x';
    const rawText = rawMatch[2];

    const dueMatch = rawText.match(/@due\((\d{4}-\d{2}-\d{2})\)/);
    const doneMatch = rawText.match(/@done\(([^)]+)\)/);
    const prioMatch = rawText.match(/!(high|med|low)\b/i);

    const priority = prioMatch
      ? (prioMatch[1].toLowerCase() as TaskPriority)
      : null;

    const cleanText = rawText
      .replace(/@due\(\d{4}-\d{2}-\d{2}\)/g, '')
      .replace(/@done\([^)]+\)/g, '')
      .replace(/!(high|med|low)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    tasks.push({
      id: `${note.id}:${lineIndex}`,
      noteId: note.id,
      noteTitle: note.title,
      lineIndex,
      rawLine: line,
      text: cleanText || rawText.trim(),
      checked,
      dueDate: dueMatch?.[1] ?? null,
      priority,
      completedAt: doneMatch?.[1] ?? null,
      tags: extractInlineTags(rawText),
    });
  });

  return tasks;
}

export function extractAllTasks(notes: NoteRecord[]): ParsedTaskItem[] {
  return notes.flatMap((note) => extractTasksFromNote(note));
}

export function toggleTaskLineInContent(
  content: string,
  lineIndex: number,
  checked: boolean,
  doneStamp = getLocalIsoDate(),
): string {
  const lines = content.split('\n');
  const line = lines[lineIndex];
  if (line === undefined) return content;
  const match = line.match(/^(\s*[-*+]\s+\[)([ xX])(\]\s+)(.*)$/);
  if (!match) return content;

  let body = match[4].replace(/\s*@done\([^)]+\)/g, '').trimEnd();
  if (checked) {
    body = `${body} @done(${doneStamp})`;
  }
  lines[lineIndex] = `${match[1]}${checked ? 'x' : ' '}${match[3]}${body}`;
  return lines.join('\n');
}

export function updateTaskMetadataInContent(
  content: string,
  lineIndex: number,
  patch: { dueDate?: string | null; priority?: TaskPriority },
): string {
  const lines = content.split('\n');
  const line = lines[lineIndex];
  if (line === undefined) return content;
  const match = line.match(/^(\s*[-*+]\s+\[[ xX]\]\s+)(.*)$/);
  if (!match) return content;

  let body = match[2];
  if (patch.dueDate !== undefined) {
    body = body.replace(/\s*@due\(\d{4}-\d{2}-\d{2}\)/g, '').trimEnd();
    if (patch.dueDate) {
      body = `${body} @due(${patch.dueDate})`;
    }
  }
  if (patch.priority !== undefined) {
    body = body.replace(/\s*!(high|med|low)\b/gi, '').trimEnd();
    if (patch.priority) {
      body = `${body} !${patch.priority}`;
    }
  }
  lines[lineIndex] = `${match[1]}${body}`;
  return lines.join('\n');
}

export function htmlToMarkdown(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, '').trim();
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const children = Array.from(el.childNodes).map(walk).join('');

    switch (tag) {
      case 'script':
      case 'style':
        return '';
      case 'h1':
        return `\n# ${children.trim()}\n\n`;
      case 'h2':
        return `\n## ${children.trim()}\n\n`;
      case 'h3':
        return `\n### ${children.trim()}\n\n`;
      case 'h4':
      case 'h5':
      case 'h6':
        return `\n#### ${children.trim()}\n\n`;
      case 'p':
      case 'div':
        return children.trim() ? `${children.trim()}\n\n` : '';
      case 'br':
        return '\n';
      case 'strong':
      case 'b':
        return children.trim() ? `**${children.trim()}**` : '';
      case 'em':
      case 'i':
        return children.trim() ? `*${children.trim()}*` : '';
      case 'del':
      case 's':
        return children.trim() ? `~~${children.trim()}~~` : '';
      case 'code':
        if (el.parentElement?.tagName.toLowerCase() === 'pre') {
          return children;
        }
        return `\`${children.trim()}\``;
      case 'pre':
        return `\n\`\`\`\n${children.trim()}\n\`\`\`\n\n`;
      case 'blockquote':
        return (
          children
            .trim()
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n') + '\n\n'
        );
      case 'a': {
        const href = el.getAttribute('href') ?? '';
        const text = children.trim() || href;
        return href ? `[${text}](${href})` : text;
      }
      case 'img': {
        const src = el.getAttribute('src') ?? '';
        const alt = el.getAttribute('alt') ?? 'image';
        return src ? `![${alt}](${src})` : '';
      }
      case 'li': {
        const parentTag = el.parentElement?.tagName.toLowerCase();
        if (parentTag === 'ol') {
          const siblings = Array.from(el.parentElement?.children ?? []);
          const index = siblings.indexOf(el) + 1;
          return `${index}. ${children.trim()}\n`;
        }
        return `- ${children.trim()}\n`;
      }
      case 'ul':
      case 'ol':
        return `\n${children}\n`;
      case 'hr':
        return '\n---\n\n';
      default:
        return children;
    }
  };

  return walk(doc.body)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
