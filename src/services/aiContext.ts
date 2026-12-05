import type { AttachmentRecord, NoteRecord } from '../types/lax';
import { searchNotes } from '../search/searchEngine';
import type { VaultSearchIndex } from '../search/vaultIndex';

const DEFAULT_MAX_CONTEXT_NOTES = 12;
const DEFAULT_MAX_CONTEXT_CHARS = 24_000;

export const AI_SYSTEM_INSTRUCTION =
  "You are Lax AI, a local-first personal notes assistant. Answer strictly from the provided Notes Context when referencing the user's notes, and ALWAYS cite referenced notes inline using exact [[Note Title]] wikilinks.";

function formatPropertiesLine(note: NoteRecord): string {
  const entries = Object.entries(note.properties ?? {}).filter(([, val]) => {
    if (Array.isArray(val)) return val.length > 0;
    if (typeof val === 'boolean') return true;
    return String(val ?? '').trim().length > 0;
  });
  if (entries.length === 0) return '';
  const rendered = entries
    .map(([key, val]) => `${key}=${Array.isArray(val) ? val.join(', ') : String(val)}`)
    .join('; ');
  return `Properties: ${rendered}\n`;
}

function collectNoteAttachmentSnippets(
  note: NoteRecord,
  attachmentsById: Map<string, AttachmentRecord>,
): string {
  if (attachmentsById.size === 0) return '';
  const ids = new Set<string>(note.attachmentIds ?? []);
  const inlineRegex = /!\[\[att:([^|\]]+)\|[^\]]+\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = inlineRegex.exec(note.content)) !== null) {
    if (match[1]) ids.add(match[1].trim());
  }
  if (ids.size === 0) return '';
  const lines: string[] = [];
  for (const id of ids) {
    const att = attachmentsById.get(id);
    const extracted = att?.extractedText?.trim();
    if (!att || !extracted) continue;
    const snippet =
      extracted.length > 600
        ? `${extracted.slice(0, 599).trimEnd()}…`
        : extracted;
    lines.push(`- [Attachment: ${att.name}] ${snippet}`);
  }
  return lines.length > 0 ? `\nAttachments:\n${lines.join('\n')}` : '';
}

/**
 * Selects top-relevant notes when querying large vaults and enforces a strict
 * payload character budget so 10,000-note vaults never trigger 413/OOM errors.
 */
export function selectBoundedNotesContext(params: {
  prompt: string;
  notes: NoteRecord[];
  attachments?: AttachmentRecord[];
  index?: VaultSearchIndex;
  maxNotes?: number;
  maxChars?: number;
}): { selectedNotes: NoteRecord[]; formattedContext: string; truncated: boolean } {
  const {
    prompt,
    notes,
    attachments = [],
    index,
    maxNotes = DEFAULT_MAX_CONTEXT_NOTES,
    maxChars = DEFAULT_MAX_CONTEXT_CHARS,
  } = params;

  if (notes.length === 0) {
    return {
      selectedNotes: [],
      formattedContext: 'The user currently has no saved notes.',
      truncated: false,
    };
  }

  const attachmentsById = new Map<string, AttachmentRecord>();
  for (const att of attachments) {
    attachmentsById.set(att.id, att);
  }

  let ranked: NoteRecord[];
  if (notes.length <= maxNotes) {
    ranked = notes;
  } else {
    const cleanPrompt = prompt.replace(/[^\w\s#-]/g, ' ').trim();
    const hits = cleanPrompt
      ? searchNotes({
          notes,
          folders: [],
          rawQuery: cleanPrompt,
          index,
        })
      : [];
    const seen = new Set<string>();
    ranked = [];
    for (const hit of hits) {
      if (ranked.length >= maxNotes) break;
      if (!seen.has(hit.note.id)) {
        seen.add(hit.note.id);
        ranked.push(hit.note);
      }
    }
    // Backfill with most recently updated notes if lexical search matched fewer than maxNotes
    if (ranked.length < maxNotes) {
      const byRecent = [...notes].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
      for (const note of byRecent) {
        if (ranked.length >= maxNotes) break;
        if (!seen.has(note.id)) {
          seen.add(note.id);
          ranked.push(note);
        }
      }
    }
  }

  const chunks: string[] = [];
  const chosen: NoteRecord[] = [];
  let usedChars = 0;
  let bodyClipped = false;

  for (let i = 0; i < ranked.length; i += 1) {
    const n = ranked[i];
    const propsLine = formatPropertiesLine(n);
    const header = `[${i + 1}] Title: [[${n.title}]]${n.category ? ` (${n.category})` : ''}\n${propsLine}`;
    const attachmentBlock = collectNoteAttachmentSnippets(n, attachmentsById);
    const remaining = maxChars - usedChars - header.length;
    if (remaining <= 80 && chosen.length > 0) break;

    const rawBody = `${n.content}${attachmentBlock}`;
    const bodyLimit = Math.max(80, Math.min(remaining, Math.floor(maxChars / 2)));
    const wasClipped = rawBody.length > bodyLimit;
    if (wasClipped) bodyClipped = true;
    const body = wasClipped
      ? `${rawBody.slice(0, bodyLimit - 1).trimEnd()}…`
      : rawBody;
    const block = `${header}${body}`;
    chunks.push(block);
    chosen.push(n);
    usedChars += block.length + 7;
    if (usedChars >= maxChars) break;
  }

  return {
    selectedNotes: chosen,
    formattedContext: chunks.join('\n\n---\n\n'),
    truncated: bodyClipped || chosen.length < notes.length,
  };
}
