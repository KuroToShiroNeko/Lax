import type {
  AttachmentRecord,
  FolderRecord,
  NoteRecord,
} from '../types/lax';
import {
  buildNestedTagTree,
  extractTasksFromNote,
  getAllNoteTags,
  type ParsedTaskItem,
  type TagTreeNode,
} from '../markdown/parsers';

export interface IndexedNoteEntry {
  note: NoteRecord;
  versionKey: string;
  titleLower: string;
  contentLower: string;
  propsLower: string;
  attTextLower: string;
  tags: string[];
  tagsLower: string[];
  tasks: ParsedTaskItem[];
  tf: Map<string, number>;
}

export function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

export class VaultSearchIndex {
  private entries = new Map<string, IndexedNoteEntry>();
  private inverted = new Map<string, Set<string>>();
  private df = new Map<string, number>();
  private cachedTagTree: TagTreeNode[] | null = null;
  private cachedKnownTags: string[] | null = null;
  private cachedTasks: ParsedTaskItem[] | null = null;
  private folderNameMap = new Map<string, string>();
  private attachmentMap = new Map<string, AttachmentRecord>();

  sync(
    notes: NoteRecord[],
    folders: FolderRecord[],
    attachments: AttachmentRecord[] = [],
  ): void {
    this.folderNameMap = new Map(
      folders.filter((f) => !f.deletedAt).map((f) => [f.id, f.name.toLowerCase()]),
    );
    this.attachmentMap = new Map(attachments.map((a) => [a.id, a]));

    const activeIds = new Set<string>();
    let changed = false;

    for (const note of notes) {
      if (note.deletedAt) continue;
      activeIds.add(note.id);

      const attStamp = (note.attachmentIds ?? [])
        .map((id) => this.attachmentMap.get(id)?.updatedAt ?? '')
        .join(',');
      const versionKey = `${note.revision ?? 1}:${note.updatedAt}:${attStamp}`;
      const existing = this.entries.get(note.id);
      if (existing && existing.versionKey === versionKey) {
        continue;
      }
      if (existing) {
        this.removeFromInvertedAndDf(existing);
      }
      const nextEntry = this.buildEntry(note, versionKey);
      this.entries.set(note.id, nextEntry);
      this.addToInvertedAndDf(nextEntry);
      changed = true;
    }

    for (const [id, entry] of this.entries.entries()) {
      if (!activeIds.has(id)) {
        this.removeFromInvertedAndDf(entry);
        this.entries.delete(id);
        changed = true;
      }
    }

    if (changed) {
      this.cachedTagTree = null;
      this.cachedKnownTags = null;
      this.cachedTasks = null;
    }
  }

  private buildEntry(note: NoteRecord, versionKey: string): IndexedNoteEntry {
    const tags = getAllNoteTags(note);
    const attText = (note.attachmentIds ?? [])
      .map((id) => this.attachmentMap.get(id)?.extractedText ?? '')
      .join(' ');
    const propsText = JSON.stringify(note.properties ?? {});
    const allTokens = tokenizeWords(
      `${note.title} ${note.title} ${tags.join(' ')} ${propsText} ${note.content} ${attText}`,
    );

    const tf = new Map<string, number>();
    for (const tok of allTokens) {
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
    }

    return {
      note,
      versionKey,
      titleLower: note.title.toLowerCase(),
      contentLower: note.content.toLowerCase(),
      propsLower: propsText.toLowerCase(),
      attTextLower: attText.toLowerCase(),
      tags,
      tagsLower: tags.map((t) => t.toLowerCase()),
      tasks: extractTasksFromNote(note),
      tf,
    };
  }

  private addToInvertedAndDf(entry: IndexedNoteEntry): void {
    for (const tok of entry.tf.keys()) {
      let bucket = this.inverted.get(tok);
      if (!bucket) {
        bucket = new Set<string>();
        this.inverted.set(tok, bucket);
      }
      bucket.add(entry.note.id);
      this.df.set(tok, (this.df.get(tok) ?? 0) + 1);
    }
  }

  private removeFromInvertedAndDf(entry: IndexedNoteEntry): void {
    for (const tok of entry.tf.keys()) {
      const bucket = this.inverted.get(tok);
      if (bucket) {
        bucket.delete(entry.note.id);
        if (bucket.size === 0) this.inverted.delete(tok);
      }
      const nextDf = (this.df.get(tok) ?? 1) - 1;
      if (nextDf <= 0) this.df.delete(tok);
      else this.df.set(tok, nextDf);
    }
  }

  getAllEntries(): IndexedNoteEntry[] {
    return Array.from(this.entries.values());
  }

  getFolderName(folderId: string | null): string {
    return folderId ? this.folderNameMap.get(folderId) ?? '' : '';
  }

  getDocFrequency(term: string): number {
    return this.df.get(term) ?? 0;
  }

  getDocumentCount(): number {
    return this.entries.size;
  }

  getCandidateEntriesForTerms(terms: string[]): IndexedNoteEntry[] {
    // Intersect inverted index for terms >= 2 chars when exact word tokens exist; fallback cleanly for short/fuzzy terms
    const usable = terms.filter((t) => /^[a-z0-9]{2,}$/.test(t));
    if (usable.length === 0) return this.getAllEntries();

    let candidateIds: Set<string> | null = null;
    for (const term of usable) {
      const exactSet = this.inverted.get(term);
      if (!exactSet) {
        // Could be a substring or fuzzy subsequence: return all entries to preserve fuzzy recall
        return this.getAllEntries();
      }
      if (!candidateIds) {
        candidateIds = new Set(exactSet);
      } else {
        for (const id of candidateIds) {
          if (!exactSet.has(id)) candidateIds.delete(id);
        }
      }
    }

    if (!candidateIds) return this.getAllEntries();
    const out: IndexedNoteEntry[] = [];
    for (const id of candidateIds) {
      const entry = this.entries.get(id);
      if (entry) out.push(entry);
    }
    return out;
  }

  getTagTree(): TagTreeNode[] {
    if (!this.cachedTagTree) {
      this.cachedTagTree = buildNestedTagTree(
        Array.from(this.entries.values()).map((e) => e.note),
      );
    }
    return this.cachedTagTree;
  }

  getKnownTags(): string[] {
    if (!this.cachedKnownTags) {
      const set = new Set<string>();
      for (const entry of this.entries.values()) {
        for (const t of entry.tags) set.add(t);
      }
      this.cachedKnownTags = Array.from(set).sort();
    }
    return this.cachedKnownTags;
  }

  getAllTasks(): ParsedTaskItem[] {
    if (!this.cachedTasks) {
      const all: ParsedTaskItem[] = [];
      for (const entry of this.entries.values()) {
        for (const task of entry.tasks) all.push(task);
      }
      this.cachedTasks = all;
    }
    return this.cachedTasks;
  }
}
