import {
  LAX_DB_STORAGE_KEY,
  createEmptyDatabase,
  isValidLaxDatabase,
  migrateDatabase,
} from './schema';
import type {
  AttachmentRecord,
  ChatMessageRecord,
  FolderRecord,
  LaxDatabase,
  NotePropertyType,
  NotePropertyValue,
  NoteRecord,
  NoteRevisionRecord,
  NotificationRecord,
  PodcastRecord,
  UserProfile,
} from '../types/lax';
import { generateUlid } from '../utils/ulid';
import {
  parsePersistedDatabase,
  readFromIndexedDb,
  serializeDatabaseForPersistence,
  writeToIndexedDb,
} from '../storage/indexedDbAdapter';
import { mergeDatabases } from '../storage/syncMerge';
import {
  deriveKeyFromPassphrase,
  generateSaltBase64,
  hashPassphraseVerifier,
  isEncryptedEnvelope,
  verifyPassphrase,
} from '../storage/crypto';
import {
  exportWorkspaceToZip,
  importWorkspaceFromZip,
} from '../markdown/zipWorkspace';
import { parseMarkdownWithFrontmatter } from '../markdown/frontmatter';
import {
  getAllNoteTags,
  toggleTaskLineInContent,
  updateTaskMetadataInContent,
  type TaskPriority,
} from '../markdown/parsers';

export class LaxStorageQuotaError extends Error {
  constructor() {
    super('Local storage quota exceeded. Export a backup or free up space.');
    this.name = 'LaxStorageQuotaError';
  }
}

export interface CreateFolderInput {
  name: string;
}

export interface CreateNoteInput {
  title: string;
  content: string;
  category?: string;
  folderId?: string | null;
  pinned?: boolean;
  isDaily?: boolean;
  dailyDate?: string | null;
  properties?: Record<string, NotePropertyValue>;
  propertyTypes?: Record<string, NotePropertyType>;
  attachmentIds?: string[];
}

export interface UpdateNotePatch {
  title?: string;
  content?: string;
  category?: string;
  folderId?: string | null;
  pinned?: boolean;
  properties?: Record<string, NotePropertyValue>;
  propertyTypes?: Record<string, NotePropertyType>;
  attachmentIds?: string[];
}

export interface NoteQueryOptions {
  folderId?: string | null;
  category?: string;
  tag?: string;
  search?: string;
  pinnedOnly?: boolean;
  limit?: number;
}

export interface CreatePodcastInput {
  title: string;
  sourceNoteIds: string[];
  script: string;
}

export interface CreateChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
  relatedNoteId?: string | null;
  citedNoteIds?: string[];
}

export interface CreateAttachmentInput {
  id?: string;
  name: string;
  mimeType: string;
  size: number;
  dataBase64: string;
  extractedText?: string;
}

type DbListener = (db: LaxDatabase) => void;

function getDefaultStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createLaxDb(storageOverride?: Storage | null) {
  const listeners = new Set<DbListener>();
  const useIndexedDb = storageOverride === undefined;
  let cachedDb: LaxDatabase | null = null;
  let activeEncryptionKey: CryptoKey | null = null;
  let vaultLocked = false;

  const getStorage = (): Storage | null =>
    storageOverride !== undefined ? storageOverride : getDefaultStorage();

  const readSyncFromLocalStorage = (): LaxDatabase => {
    const storage = getStorage();
    if (!storage) {
      return createEmptyDatabase();
    }
    try {
      const raw = storage.getItem(LAX_DB_STORAGE_KEY);
      if (!raw) {
        return createEmptyDatabase();
      }
      const parsed: unknown = JSON.parse(raw);
      if (isEncryptedEnvelope(parsed)) {
        vaultLocked = true;
        return createEmptyDatabase();
      }
      if (!isValidLaxDatabase(parsed)) {
        return createEmptyDatabase();
      }
      return migrateDatabase(parsed);
    } catch {
      return createEmptyDatabase();
    }
  };

  const read = (): LaxDatabase => {
    if (cachedDb) return cachedDb;
    cachedDb = readSyncFromLocalStorage();
    return cachedDb;
  };

  const notify = (db: LaxDatabase) => {
    listeners.forEach((listener) => listener(db));
  };

  const persistAsync = async (db: LaxDatabase) => {
    const serialized = await serializeDatabaseForPersistence(
      db,
      activeEncryptionKey,
    );
    if (useIndexedDb) {
      await writeToIndexedDb(serialized);
    }
    const storage = getStorage();
    if (storage && db.profile.vaultSecurity?.encryptAtRest) {
      try {
        storage.setItem(LAX_DB_STORAGE_KEY, serialized);
      } catch {
        // IndexedDB holds the full encrypted vault when localStorage exceeds quota
      }
    }
  };

  const write = (nextDb: LaxDatabase): LaxDatabase => {
    const now = new Date().toISOString();
    const migrated = migrateDatabase(nextDb);
    const stamped: LaxDatabase = {
      ...migrated,
      meta: {
        ...migrated.meta,
        updatedAt: now,
      },
    };
    cachedDb = stamped;

    const storage = getStorage();
    if (storage && !stamped.profile.vaultSecurity?.encryptAtRest) {
      try {
        storage.setItem(LAX_DB_STORAGE_KEY, JSON.stringify(stamped));
      } catch (err) {
        if (
          err instanceof DOMException &&
          (err.name === 'QuotaExceededError' || err.code === 22)
        ) {
          if (!useIndexedDb) {
            throw new LaxStorageQuotaError();
          }
          // When IndexedDB is active, store compact mirror or let IDB hold the primary payload
        } else {
          throw err;
        }
      }
    }

    if (useIndexedDb || stamped.profile.vaultSecurity?.encryptAtRest) {
      void persistAsync(stamped);
    }

    notify(stamped);
    return stamped;
  };

  const hydrateFromIndexedDb = async (): Promise<{
    db: LaxDatabase;
    locked: boolean;
  }> => {
    if (!useIndexedDb) {
      return { db: read(), locked: vaultLocked };
    }
    const idbPayload = await readFromIndexedDb();
    if (!idbPayload) {
      const initial = read();
      return { db: initial, locked: vaultLocked };
    }
    const parsed = await parsePersistedDatabase(idbPayload, activeEncryptionKey);
    if (parsed.locked) {
      vaultLocked = true;
      return { db: createEmptyDatabase(), locked: true };
    }
    if (parsed.rawJson) {
      try {
        const obj: unknown = JSON.parse(parsed.rawJson);
        if (isValidLaxDatabase(obj)) {
          const migrated = migrateDatabase(obj);
          cachedDb = migrated;
          vaultLocked = false;
          notify(migrated);
          return { db: migrated, locked: false };
        }
      } catch {
        // Fallback to existing localStorage read
      }
    }
    return { db: read(), locked: false };
  };

  const mutate = (
    updater: (draft: LaxDatabase, nowIso: string) => LaxDatabase,
  ): LaxDatabase => {
    const current = read();
    const nowIso = new Date().toISOString();
    const updated = updater(current, nowIso);
    return write(updated);
  };

  const pushNotification = (
    db: LaxDatabase,
    title: string,
    body: string,
    nowIso: string,
  ): NotificationRecord[] => [
    {
      id: generateUlid(),
      title,
      body,
      read: false,
      createdAt: nowIso,
    },
    ...db.notifications.slice(0, 49),
  ];

  const profileRepo = {
    get(): UserProfile {
      return read().profile;
    },
    update(patch: Partial<UserProfile>): UserProfile {
      const next = mutate((db) => ({
        ...db,
        profile: {
          ...db.profile,
          ...patch,
          displayName:
            patch.displayName !== undefined
              ? patch.displayName.trim()
              : db.profile.displayName,
        },
      }));
      return next.profile;
    },
  };

  const foldersRepo = {
    list(): FolderRecord[] {
      return [...read().folders]
        .filter((f) => !f.deletedAt)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    getById(id: string): FolderRecord | null {
      return read().folders.find((f) => f.id === id && !f.deletedAt) ?? null;
    },
    create(input: CreateFolderInput): FolderRecord {
      const trimmed = input.name.trim();
      if (!trimmed) {
        throw new Error('Folder name cannot be empty.');
      }
      let created: FolderRecord | null = null;
      mutate((db, nowIso) => {
        created = {
          id: generateUlid(),
          name: trimmed,
          revision: 1,
          deviceId: db.meta.deviceId,
          deletedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return {
          ...db,
          folders: [created, ...db.folders],
          notifications: pushNotification(
            db,
            'Folder created',
            `Created folder "${trimmed}".`,
            nowIso,
          ),
        };
      });
      if (!created) throw new Error('Failed to create folder.');
      return created;
    },
    rename(id: string, name: string): FolderRecord {
      const trimmed = name.trim();
      if (!trimmed) {
        throw new Error('Folder name cannot be empty.');
      }
      let updatedRecord: FolderRecord | null = null;
      mutate((db, nowIso) => {
        const folders = db.folders.map((folder) => {
          if (folder.id !== id) return folder;
          updatedRecord = {
            ...folder,
            name: trimmed,
            revision: (folder.revision ?? 1) + 1,
            deviceId: db.meta.deviceId,
            updatedAt: nowIso,
          };
          return updatedRecord;
        });
        return { ...db, folders };
      });
      if (!updatedRecord) throw new Error('Folder not found.');
      return updatedRecord;
    },
    delete(id: string): void {
      mutate((db, nowIso) => {
        const target = db.folders.find((f) => f.id === id && !f.deletedAt);
        return {
          ...db,
          folders: db.folders.map((f) =>
            f.id === id
              ? {
                  ...f,
                  deletedAt: nowIso,
                  revision: (f.revision ?? 1) + 1,
                  updatedAt: nowIso,
                }
              : f,
          ),
          notes: db.notes.map((note) =>
            note.folderId === id
              ? {
                  ...note,
                  folderId: null,
                  revision: (note.revision ?? 1) + 1,
                  updatedAt: nowIso,
                }
              : note,
          ),
          notifications: target
            ? pushNotification(
                db,
                'Folder removed',
                `Deleted folder "${target.name}". Notes inside remain in My Notes.`,
                nowIso,
              )
            : db.notifications,
        };
      });
    },
  };

  const notesRepo = {
    list(options: NoteQueryOptions = {}): NoteRecord[] {
      let items = [...read().notes].filter((n) => !n.deletedAt);
      if (options.folderId !== undefined) {
        items = items.filter((n) => n.folderId === options.folderId);
      }
      if (options.category) {
        const targetCategory = options.category.trim().toLowerCase();
        items = items.filter(
          (n) => n.category.trim().toLowerCase() === targetCategory,
        );
      }
      if (options.tag) {
        const targetTag = options.tag.trim().replace(/^#/, '').toLowerCase();
        items = items.filter((n) =>
          getAllNoteTags(n).some(
            (t) =>
              t.toLowerCase() === targetTag ||
              t.toLowerCase().startsWith(`${targetTag}/`),
          ),
        );
      }
      if (options.pinnedOnly) {
        items = items.filter((n) => n.pinned);
      }
      if (options.search && options.search.trim()) {
        const query = options.search.trim().toLowerCase();
        items = items.filter(
          (n) =>
            n.title.toLowerCase().includes(query) ||
            n.content.toLowerCase().includes(query) ||
            n.category.toLowerCase().includes(query),
        );
      }
      items.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
      if (options.limit && options.limit > 0) {
        return items.slice(0, options.limit);
      }
      return items;
    },
    getById(id: string): NoteRecord | null {
      return read().notes.find((n) => n.id === id && !n.deletedAt) ?? null;
    },
    getOrCreateDailyNote(
      dateStr = new Date().toISOString().slice(0, 10),
    ): NoteRecord {
      const existing = read().notes.find(
        (n) =>
          !n.deletedAt &&
          ((n.isDaily && n.dailyDate === dateStr) || n.title === dateStr),
      );
      if (existing) return existing;

      return notesRepo.create({
        title: dateStr,
        content: `# ${dateStr}\n\n- [ ] `,
        category: 'Daily',
        isDaily: true,
        dailyDate: dateStr,
        properties: { Date: dateStr, Status: 'Active' },
        propertyTypes: { Date: 'date', Status: 'select' },
      });
    },
    create(input: CreateNoteInput): NoteRecord {
      const title = input.title.trim();
      const content = input.content;
      if (!title && !content.trim()) {
        throw new Error('Note must have a title or content.');
      }
      let created: NoteRecord | null = null;
      mutate((db, nowIso) => {
        created = {
          id: generateUlid(),
          title: title || 'Untitled Note',
          content,
          category: input.category?.trim() ?? '',
          folderId: input.folderId ?? null,
          pinned: Boolean(input.pinned),
          isDaily: input.isDaily ?? false,
          dailyDate: input.dailyDate ?? null,
          properties: input.properties ?? {},
          propertyTypes: input.propertyTypes ?? {},
          attachmentIds: input.attachmentIds ?? [],
          revision: 1,
          deviceId: db.meta.deviceId,
          deletedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const initialRev: NoteRevisionRecord = {
          id: generateUlid(),
          noteId: created.id,
          title: created.title,
          content: created.content,
          properties: created.properties,
          createdAt: nowIso,
        };
        return {
          ...db,
          notes: [created, ...db.notes],
          revisions: [initialRev, ...(db.revisions ?? [])].slice(0, 300),
          notifications: pushNotification(
            db,
            'Note saved',
            `Saved "${created.title}".`,
            nowIso,
          ),
        };
      });
      if (!created) throw new Error('Failed to create note.');
      return created;
    },
    update(id: string, patch: UpdateNotePatch): NoteRecord {
      let updatedNote: NoteRecord | null = null;
      mutate((db, nowIso) => {
        const revisions = [...(db.revisions ?? [])];
        const notes = db.notes.map((note) => {
          if (note.id !== id) return note;
          const nextTitle =
            patch.title !== undefined
              ? patch.title.trim() || 'Untitled Note'
              : note.title;
          const nextContent =
            patch.content !== undefined ? patch.content : note.content;
          const changedBody =
            nextTitle !== note.title || nextContent !== note.content;

          updatedNote = {
            ...note,
            title: nextTitle,
            content: nextContent,
            category:
              patch.category !== undefined
                ? patch.category.trim()
                : note.category,
            folderId:
              patch.folderId !== undefined ? patch.folderId : note.folderId,
            pinned: patch.pinned !== undefined ? patch.pinned : note.pinned,
            properties:
              patch.properties !== undefined
                ? patch.properties
                : note.properties,
            propertyTypes:
              patch.propertyTypes !== undefined
                ? patch.propertyTypes
                : note.propertyTypes,
            attachmentIds:
              patch.attachmentIds !== undefined
                ? patch.attachmentIds
                : note.attachmentIds,
            revision: (note.revision ?? 1) + 1,
            deviceId: db.meta.deviceId,
            updatedAt: nowIso,
          };

          if (changedBody) {
            revisions.unshift({
              id: generateUlid(),
              noteId: note.id,
              title: updatedNote.title,
              content: updatedNote.content,
              properties: updatedNote.properties,
              createdAt: nowIso,
            });
          }

          return updatedNote;
        });
        return { ...db, notes, revisions: revisions.slice(0, 300) };
      });
      if (!updatedNote) throw new Error('Note not found.');
      return updatedNote;
    },
    toggleTaskAtLine(
      noteId: string,
      lineIndex: number,
      checked: boolean,
    ): NoteRecord {
      const note = notesRepo.getById(noteId);
      if (!note) throw new Error('Note not found.');
      const nextContent = toggleTaskLineInContent(
        note.content,
        lineIndex,
        checked,
      );
      return notesRepo.update(noteId, { content: nextContent });
    },
    updateTaskMetadataAtLine(
      noteId: string,
      lineIndex: number,
      patch: { dueDate?: string | null; priority?: TaskPriority },
    ): NoteRecord {
      const note = notesRepo.getById(noteId);
      if (!note) throw new Error('Note not found.');
      const nextContent = updateTaskMetadataInContent(
        note.content,
        lineIndex,
        patch,
      );
      return notesRepo.update(noteId, { content: nextContent });
    },
    delete(id: string): void {
      mutate((db, nowIso) => {
        const target = db.notes.find((n) => n.id === id && !n.deletedAt);
        return {
          ...db,
          notes: db.notes.map((n) =>
            n.id === id
              ? {
                  ...n,
                  deletedAt: nowIso,
                  revision: (n.revision ?? 1) + 1,
                  updatedAt: nowIso,
                }
              : n,
          ),
          notifications: target
            ? pushNotification(
                db,
                'Note deleted',
                `Deleted "${target.title}".`,
                nowIso,
              )
            : db.notifications,
        };
      });
    },
  };

  const revisionsRepo = {
    listForNote(noteId: string): NoteRevisionRecord[] {
      return (read().revisions ?? [])
        .filter((r) => r.noteId === noteId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    restore(revisionId: string): NoteRecord {
      const rev = (read().revisions ?? []).find((r) => r.id === revisionId);
      if (!rev) throw new Error('Revision not found.');
      return notesRepo.update(rev.noteId, {
        title: rev.title,
        content: rev.content,
        properties: rev.properties,
      });
    },
  };

  const attachmentsRepo = {
    list(): AttachmentRecord[] {
      return [...(read().attachments ?? [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    },
    getById(id: string): AttachmentRecord | null {
      return (read().attachments ?? []).find((a) => a.id === id) ?? null;
    },
    add(input: CreateAttachmentInput): AttachmentRecord {
      let created: AttachmentRecord | null = null;
      mutate((db, nowIso) => {
        created = {
          id: input.id ?? generateUlid(),
          name: input.name,
          mimeType: input.mimeType,
          size: input.size,
          dataBase64: input.dataBase64,
          extractedText: input.extractedText ?? '',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return {
          ...db,
          attachments: [created, ...(db.attachments ?? [])],
        };
      });
      if (!created) throw new Error('Failed to save attachment.');
      return created;
    },
    updateExtractedText(id: string, extractedText: string): void {
      mutate((db, nowIso) => ({
        ...db,
        attachments: (db.attachments ?? []).map((att) =>
          att.id === id
            ? { ...att, extractedText, updatedAt: nowIso }
            : att,
        ),
      }));
    },
    delete(id: string): void {
      mutate((db) => ({
        ...db,
        attachments: (db.attachments ?? []).filter((a) => a.id !== id),
      }));
    },
  };

  const podcastsRepo = {
    list(): PodcastRecord[] {
      return [...read().podcasts].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    },
    create(input: CreatePodcastInput): PodcastRecord {
      let created: PodcastRecord | null = null;
      mutate((db, nowIso) => {
        created = {
          id: generateUlid(),
          title: input.title.trim() || 'Untitled Podcast',
          sourceNoteIds: input.sourceNoteIds,
          script: input.script,
          createdAt: nowIso,
        };
        return {
          ...db,
          podcasts: [created, ...db.podcasts],
          notifications: pushNotification(
            db,
            'Podcast ready',
            `Compiled "${created.title}" from ${input.sourceNoteIds.length} note(s).`,
            nowIso,
          ),
        };
      });
      if (!created) throw new Error('Failed to create podcast.');
      return created;
    },
    delete(id: string): void {
      mutate((db) => ({
        ...db,
        podcasts: db.podcasts.filter((p) => p.id !== id),
      }));
    },
  };

  const chatRepo = {
    list(): ChatMessageRecord[] {
      return [...read().chatSessions];
    },
    append(input: CreateChatMessageInput): ChatMessageRecord {
      let created: ChatMessageRecord | null = null;
      mutate((db, nowIso) => {
        created = {
          id: generateUlid(),
          role: input.role,
          content: input.content,
          relatedNoteId: input.relatedNoteId ?? null,
          citedNoteIds: input.citedNoteIds ?? [],
          createdAt: nowIso,
        };
        return {
          ...db,
          chatSessions: [...db.chatSessions, created],
        };
      });
      if (!created) throw new Error('Failed to append chat message.');
      return created;
    },
    clear(): void {
      mutate((db) => ({
        ...db,
        chatSessions: [],
      }));
    },
  };

  const notificationsRepo = {
    list(): NotificationRecord[] {
      return [...read().notifications];
    },
    markAllRead(): void {
      mutate((db) => ({
        ...db,
        notifications: db.notifications.map((n) => ({ ...n, read: true })),
      }));
    },
    clear(): void {
      mutate((db) => ({
        ...db,
        notifications: [],
      }));
    },
  };

  const exportJson = (): string => JSON.stringify(read(), null, 2);

  const importJson = (jsonString: string, merge = false): LaxDatabase => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonString);
    } catch {
      throw new Error('Invalid JSON backup file.');
    }
    if (!isValidLaxDatabase(parsed)) {
      throw new Error('Backup JSON does not match Lax database schema.');
    }
    const incoming = migrateDatabase(parsed);
    if (merge) {
      return write(mergeDatabases(read(), incoming));
    }
    return write(incoming);
  };

  const exportZipBytes = (): Uint8Array => exportWorkspaceToZip(read());

  const importZipBytes = (zipBytes: Uint8Array): { importedNotes: number } => {
    const parsed = importWorkspaceFromZip(zipBytes);
    const folderIdByName = new Map<string, string>();
    for (const f of foldersRepo.list()) {
      folderIdByName.set(f.name.toLowerCase(), f.id);
    }
    for (const folderInput of parsed.folders) {
      if (!folderIdByName.has(folderInput.name.toLowerCase())) {
        const created = foldersRepo.create({ name: folderInput.name });
        folderIdByName.set(created.name.toLowerCase(), created.id);
      }
    }
    for (const att of parsed.attachments) {
      if (!attachmentsRepo.getById(att.id)) {
        attachmentsRepo.add(att);
      }
    }
    let count = 0;
    for (const noteInput of parsed.notes) {
      const folderId = noteInput.folderName
        ? folderIdByName.get(noteInput.folderName.toLowerCase()) ?? null
        : null;
      notesRepo.create({
        title: noteInput.title,
        content: noteInput.content,
        category: noteInput.category,
        folderId,
        pinned: noteInput.pinned,
        isDaily: Boolean(noteInput.dailyDate),
        dailyDate: noteInput.dailyDate,
        properties: noteInput.properties,
        propertyTypes: noteInput.propertyTypes,
      });
      count += 1;
    }
    return { importedNotes: count };
  };

  const importMarkdownFiles = (
    files: Array<{ name: string; content: string }>,
  ): { importedNotes: number } => {
    let count = 0;
    const folderIdByName = new Map<string, string>();
    for (const f of foldersRepo.list()) {
      folderIdByName.set(f.name.toLowerCase(), f.id);
    }

    for (const file of files) {
      const parsed = parseMarkdownWithFrontmatter(file.content, file.name);
      let folderId: string | null = null;
      if (parsed.folderName) {
        const key = parsed.folderName.toLowerCase();
        folderId =
          folderIdByName.get(key) ??
          (() => {
            const f = foldersRepo.create({ name: parsed.folderName! });
            folderIdByName.set(key, f.id);
            return f.id;
          })();
      }
      notesRepo.create({
        title: parsed.title,
        content: parsed.content,
        category: parsed.category,
        folderId,
        pinned: parsed.pinned,
        isDaily: Boolean(parsed.dailyDate),
        dailyDate: parsed.dailyDate,
        properties: parsed.properties,
        propertyTypes: parsed.propertyTypes,
      });
      count += 1;
    }
    return { importedNotes: count };
  };

  const vaultSecurity = {
    isLocked(): boolean {
      return vaultLocked;
    },
    async enable(passphrase: string, encryptAtRest = true): Promise<void> {
      const trimmed = passphrase.trim();
      if (trimmed.length < 4) {
        throw new Error('Passphrase/PIN must be at least 4 characters.');
      }
      const salt = generateSaltBase64();
      const verifierHash = await hashPassphraseVerifier(trimmed, salt);
      getStorage()?.setItem(
        `${LAX_DB_STORAGE_KEY}.salt`,
        JSON.stringify({ salt, verifierHash }),
      );
      activeEncryptionKey = encryptAtRest
        ? await deriveKeyFromPassphrase(trimmed, salt)
        : null;
      vaultLocked = false;
      profileRepo.update({
        vaultSecurity: {
          enabled: true,
          salt,
          verifierHash,
          encryptAtRest,
        },
      });
    },
    async unlock(passphrase: string): Promise<boolean> {
      const idbPayload = useIndexedDb ? await readFromIndexedDb() : null;
      const localRaw = getStorage()?.getItem(LAX_DB_STORAGE_KEY) ?? null;
      const rawCandidate = idbPayload ?? localRaw;

      const currentProfileSec = read().profile.vaultSecurity;
      if (currentProfileSec?.enabled && !isEncryptedEnvelope(rawCandidate)) {
        const ok = await verifyPassphrase(
          passphrase,
          currentProfileSec.salt,
          currentProfileSec.verifierHash,
        );
        if (!ok) return false;
        vaultLocked = false;
        if (currentProfileSec.encryptAtRest) {
          activeEncryptionKey = await deriveKeyFromPassphrase(
            passphrase,
            currentProfileSec.salt,
          );
        }
        return true;
      }

      // Encrypted at rest: try decrypting using stored or derived salt?
      // Store unencrypted salt metadata key alongside envelope so decryption can always derive key
      const saltKey = `${LAX_DB_STORAGE_KEY}.salt`;
      const storedSalt = getStorage()?.getItem(saltKey);
      if (!storedSalt || !rawCandidate) return false;
      try {
        const { salt, verifierHash } = JSON.parse(storedSalt) as {
          salt: string;
          verifierHash: string;
        };
        const ok = await verifyPassphrase(passphrase, salt, verifierHash);
        if (!ok) return false;
        activeEncryptionKey = await deriveKeyFromPassphrase(passphrase, salt);
        const res = await parsePersistedDatabase(
          rawCandidate,
          activeEncryptionKey,
        );
        if (res.rawJson) {
          const parsed = JSON.parse(res.rawJson);
          if (isValidLaxDatabase(parsed)) {
            cachedDb = migrateDatabase(parsed);
            vaultLocked = false;
            notify(cachedDb);
            return true;
          }
        }
      } catch {
        return false;
      }
      return false;
    },
    lock(): void {
      if (read().profile.vaultSecurity?.enabled) {
        const sec = read().profile.vaultSecurity!;
        getStorage()?.setItem(
          `${LAX_DB_STORAGE_KEY}.salt`,
          JSON.stringify({ salt: sec.salt, verifierHash: sec.verifierHash }),
        );
        vaultLocked = true;
      }
    },
    disable(): void {
      activeEncryptionKey = null;
      vaultLocked = false;
      getStorage()?.removeItem(`${LAX_DB_STORAGE_KEY}.salt`);
      profileRepo.update({ vaultSecurity: null });
    },
  };

  const resetDatabase = (): LaxDatabase => {
    activeEncryptionKey = null;
    vaultLocked = false;
    getStorage()?.removeItem(`${LAX_DB_STORAGE_KEY}.salt`);
    const empty = createEmptyDatabase();
    return write(empty);
  };

  const subscribe = (listener: DbListener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return {
    read,
    write,
    hydrateFromIndexedDb,
    profileRepo,
    foldersRepo,
    notesRepo,
    revisionsRepo,
    attachmentsRepo,
    podcastsRepo,
    chatRepo,
    notificationsRepo,
    vaultSecurity,
    exportJson,
    importJson,
    exportZipBytes,
    importZipBytes,
    importMarkdownFiles,
    resetDatabase,
    subscribe,
  };
}

export const laxDb = createLaxDb();
