import type {
  AttachmentRecord,
  FolderRecord,
  NoteRecord,
} from '../types/lax';
import { extractTasksFromNote, getAllNoteTags } from '../markdown/parsers';

export interface ParsedSearchQuery {
  tags: string[];
  folder: string | null;
  isTask: boolean;
  isOpenTask: boolean;
  isDoneTask: boolean;
  isPinned: boolean;
  isDaily: boolean;
  updatedWithinDays: number | null;
  textTerms: string[];
}

export interface SearchHit {
  note: NoteRecord;
  score: number;
  snippet: string;
  matchedFields: string[];
}

export function parseSearchQuery(rawQuery: string): ParsedSearchQuery {
  const result: ParsedSearchQuery = {
    tags: [],
    folder: null,
    isTask: false,
    isOpenTask: false,
    isDoneTask: false,
    isPinned: false,
    isDaily: false,
    updatedWithinDays: null,
    textTerms: [],
  };

  const parts = rawQuery.trim().split(/\s+/).filter(Boolean);
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower.startsWith('tag:')) {
      const val = lower.slice(4).replace(/^#/, '');
      if (val) result.tags.push(val);
    } else if (lower.startsWith('in:')) {
      const val = lower.slice(3);
      if (val) result.folder = val;
    } else if (lower === 'is:task') {
      result.isTask = true;
    } else if (lower === 'is:open') {
      result.isOpenTask = true;
    } else if (lower === 'is:done') {
      result.isDoneTask = true;
    } else if (lower === 'is:pinned') {
      result.isPinned = true;
    } else if (lower === 'is:daily') {
      result.isDaily = true;
    } else if (/^updated:(\d+)([dh])$/.test(lower)) {
      const m = lower.match(/^updated:(\d+)([dh])$/)!;
      const num = Number(m[1]);
      result.updatedWithinDays = m[2] === 'h' ? num / 24 : num;
    } else {
      result.textTerms.push(lower);
    }
  }

  return result;
}

function fuzzySubsequenceScore(haystack: string, needle: string): number {
  if (!needle) return 0;
  const idx = haystack.indexOf(needle);
  if (idx !== -1) {
    return 100 - Math.min(40, idx);
  }
  let hIdx = 0;
  let nIdx = 0;
  let gaps = 0;
  while (hIdx < haystack.length && nIdx < needle.length) {
    if (haystack[hIdx] === needle[nIdx]) {
      nIdx += 1;
    } else if (nIdx > 0) {
      gaps += 1;
    }
    hIdx += 1;
  }
  if (nIdx < needle.length) return 0;
  return Math.max(10, 60 - gaps);
}

function extractSnippet(text: string, term: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (!term) return clean.slice(0, 120);
  const idx = clean.toLowerCase().indexOf(term.toLowerCase());
  if (idx === -1) return clean.slice(0, 120);
  const start = Math.max(0, idx - 35);
  const end = Math.min(clean.length, idx + term.length + 75);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end)}${suffix}`;
}

export function searchNotes(params: {
  notes: NoteRecord[];
  folders: FolderRecord[];
  attachments?: AttachmentRecord[];
  rawQuery: string;
  nowMs?: number;
}): SearchHit[] {
  const { notes, folders, attachments = [], rawQuery, nowMs = Date.now() } = params;
  const parsed = parseSearchQuery(rawQuery);
  const folderNameMap = new Map(
    folders.filter((f) => !f.deletedAt).map((f) => [f.id, f.name.toLowerCase()]),
  );
  const attachmentById = new Map(attachments.map((a) => [a.id, a]));

  const hits: SearchHit[] = [];

  for (const note of notes) {
    if (note.deletedAt) continue;

    // Operator filters
    if (parsed.isPinned && !note.pinned) continue;
    if (parsed.isDaily && !note.isDaily) continue;

    if (parsed.folder) {
      const fName = note.folderId ? folderNameMap.get(note.folderId) ?? '' : '';
      if (!fName.includes(parsed.folder)) continue;
    }

    const noteTags = getAllNoteTags(note).map((t) => t.toLowerCase());
    if (parsed.tags.length > 0) {
      const hasAll = parsed.tags.every((qt) =>
        noteTags.some((nt) => nt === qt || nt.startsWith(`${qt}/`)),
      );
      if (!hasAll) continue;
    }

    if (parsed.isTask || parsed.isOpenTask || parsed.isDoneTask) {
      const tasks = extractTasksFromNote(note);
      if (parsed.isTask && tasks.length === 0) continue;
      if (parsed.isOpenTask && !tasks.some((t) => !t.checked)) continue;
      if (parsed.isDoneTask && !tasks.some((t) => t.checked)) continue;
    }

    if (parsed.updatedWithinDays !== null) {
      const updatedMs = new Date(note.updatedAt).getTime();
      const cutoff = nowMs - parsed.updatedWithinDays * 86_400_000;
      if (updatedMs < cutoff) continue;
    }

    if (parsed.textTerms.length === 0) {
      hits.push({
        note,
        score: note.pinned ? 120 : 100,
        snippet: note.content.replace(/\s+/g, ' ').trim().slice(0, 120),
        matchedFields: ['filter'],
      });
      continue;
    }

    const titleLower = note.title.toLowerCase();
    const contentLower = note.content.toLowerCase();
    const propsLower = JSON.stringify(note.properties ?? {}).toLowerCase();
    const tagsLower = noteTags.join(' ');
    const attTextLower = (note.attachmentIds ?? [])
      .map((id) => attachmentById.get(id)?.extractedText ?? '')
      .join(' ')
      .toLowerCase();

    let totalScore = 0;
    const matchedFields = new Set<string>();
    let allTermsMatched = true;

    for (const term of parsed.textTerms) {
      const titleScore = fuzzySubsequenceScore(titleLower, term) * 3;
      const tagScore = fuzzySubsequenceScore(tagsLower, term) * 2;
      const propScore = propsLower.includes(term) ? 80 : 0;
      const bodyScore = contentLower.includes(term)
        ? 100
        : fuzzySubsequenceScore(contentLower.slice(0, 4000), term);
      const attScore = attTextLower.includes(term) ? 70 : 0;

      const best = Math.max(titleScore, tagScore, propScore, bodyScore, attScore);
      if (best <= 0) {
        allTermsMatched = false;
        break;
      }
      if (titleScore > 0) matchedFields.add('title');
      if (tagScore > 0) matchedFields.add('tags');
      if (propScore > 0) matchedFields.add('properties');
      if (bodyScore > 0) matchedFields.add('content');
      if (attScore > 0) matchedFields.add('attachment');
      totalScore += best;
    }

    if (!allTermsMatched) continue;

    const firstTerm = parsed.textTerms[0] ?? '';
    const snippetSource = matchedFields.has('attachment') && !contentLower.includes(firstTerm)
      ? attTextLower
      : note.content;

    hits.push({
      note,
      score: totalScore + (note.pinned ? 25 : 0),
      snippet: extractSnippet(snippetSource, firstTerm),
      matchedFields: Array.from(matchedFields),
    });
  }

  return hits.sort((a, b) => b.score - a.score);
}

function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * Local TF-IDF cosine-similarity semantic search over notes & extracted attachments.
 * Runs 100% locally with zero network calls.
 */
export function semanticSearchNotes(params: {
  notes: NoteRecord[];
  attachments?: AttachmentRecord[];
  query: string;
  limit?: number;
}): SearchHit[] {
  const { notes, attachments = [], query, limit = 8 } = params;
  const queryTokens = tokenizeWords(query);
  if (queryTokens.length === 0) return [];

  const activeNotes = notes.filter((n) => !n.deletedAt);
  if (activeNotes.length === 0) return [];

  const attachmentById = new Map(attachments.map((a) => [a.id, a]));
  const docs = activeNotes.map((note) => {
    const attText = (note.attachmentIds ?? [])
      .map((id) => attachmentById.get(id)?.extractedText ?? '')
      .join(' ');
    const tokens = tokenizeWords(
      `${note.title} ${note.title} ${note.category} ${note.content} ${attText}`,
    );
    const freq = new Map<string, number>();
    for (const t of tokens) {
      freq.set(t, (freq.get(t) ?? 0) + 1);
    }
    return { note, tokens, freq };
  });

  const df = new Map<string, number>();
  for (const doc of docs) {
    for (const term of doc.freq.keys()) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const N = docs.length;
  const idf = (term: string) => Math.log(1 + N / (1 + (df.get(term) ?? 0)));

  const qFreq = new Map<string, number>();
  for (const t of queryTokens) qFreq.set(t, (qFreq.get(t) ?? 0) + 1);

  let qNorm = 0;
  const qVec = new Map<string, number>();
  for (const [term, count] of qFreq.entries()) {
    const w = count * idf(term);
    qVec.set(term, w);
    qNorm += w * w;
  }
  qNorm = Math.sqrt(qNorm) || 1;

  const scored: SearchHit[] = [];
  for (const doc of docs) {
    let dot = 0;
    let dNorm = 0;
    for (const [term, count] of doc.freq.entries()) {
      const w = count * idf(term);
      dNorm += w * w;
      const qw = qVec.get(term);
      if (qw) dot += w * qw;
    }
    dNorm = Math.sqrt(dNorm) || 1;
    const similarity = dot / (qNorm * dNorm);
    if (similarity > 0.02) {
      scored.push({
        note: doc.note,
        score: Math.round(similarity * 1000),
        snippet: extractSnippet(doc.note.content, queryTokens[0]),
        matchedFields: ['semantic'],
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
