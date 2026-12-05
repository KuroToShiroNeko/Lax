import type { NoteRecord } from '../types/lax';
import { searchNotes } from '../search/searchEngine';
import type { VaultSearchIndex } from '../search/vaultIndex';

const DEFAULT_MAX_CONTEXT_NOTES = 12;
const DEFAULT_MAX_CONTEXT_CHARS = 24_000;

export const AI_SYSTEM_INSTRUCTION =
  "You are Lax AI, a local-first personal notes assistant. Answer strictly from the provided Notes Context when referencing the user's notes, and ALWAYS cite referenced notes inline using exact [[Note Title]] wikilinks.";

/**
 * Selects top-relevant notes when querying large vaults and enforces a strict
 * payload character budget so 10,000-note vaults never trigger 413/OOM errors.
 */
export function selectBoundedNotesContext(params: {
  prompt: string;
  notes: NoteRecord[];
  index?: VaultSearchIndex;
  maxNotes?: number;
  maxChars?: number;
}): { selectedNotes: NoteRecord[]; formattedContext: string } {
  const {
    prompt,
    notes,
    index,
    maxNotes = DEFAULT_MAX_CONTEXT_NOTES,
    maxChars = DEFAULT_MAX_CONTEXT_CHARS,
  } = params;

  if (notes.length === 0) {
    return {
      selectedNotes: [],
      formattedContext: 'The user currently has no saved notes.',
    };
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

  for (let i = 0; i < ranked.length; i += 1) {
    const n = ranked[i];
    const header = `[${i + 1}] Title: [[${n.title}]]${n.category ? ` (${n.category})` : ''}\n`;
    const remaining = maxChars - usedChars - header.length;
    if (remaining <= 80 && chosen.length > 0) break;

    const bodyLimit = Math.max(80, Math.min(remaining, Math.floor(maxChars / 2)));
    const body =
      n.content.length > bodyLimit
        ? `${n.content.slice(0, bodyLimit - 1).trimEnd()}…`
        : n.content;
    const block = `${header}${body}`;
    chunks.push(block);
    chosen.push(n);
    usedChars += block.length + 7;
    if (usedChars >= maxChars) break;
  }

  return {
    selectedNotes: chosen,
    formattedContext: chunks.join('\n\n---\n\n'),
  };
}
