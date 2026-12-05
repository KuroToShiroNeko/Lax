import {
  LAX_DB_STORAGE_KEY,
  createEmptyDatabase,
  isValidLaxDatabase,
} from './schema';
import type {
  ChatMessageRecord,
  FolderRecord,
  LaxDatabase,
  NoteRecord,
  NotificationRecord,
  PodcastRecord,
  UserProfile,
} from '../types/lax';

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
}

export interface UpdateNotePatch {
  title?: string;
  content?: string;
  category?: string;
  folderId?: string | null;
  pinned?: boolean;
}

export interface NoteQueryOptions {
  folderId?: string | null;
  category?: string;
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
}

type DbListener = (db: LaxDatabase) => void;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `lax_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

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

  const getStorage = (): Storage | null =>
    storageOverride !== undefined ? storageOverride : getDefaultStorage();

  const read = (): LaxDatabase => {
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
      if (!isValidLaxDatabase(parsed)) {
        return createEmptyDatabase();
      }
      return parsed;
    } catch {
      return createEmptyDatabase();
    }
  };

  const notify = (db: LaxDatabase) => {
    listeners.forEach((listener) => listener(db));
  };

  const write = (nextDb: LaxDatabase): LaxDatabase => {
    const now = new Date().toISOString();
    const stamped: LaxDatabase = {
      ...nextDb,
      meta: {
        ...nextDb.meta,
        updatedAt: now,
      },
    };
    const storage = getStorage();
    if (storage) {
      try {
        storage.setItem(LAX_DB_STORAGE_KEY, JSON.stringify(stamped));
      } catch (err) {
        if (
          err instanceof DOMException &&
          (err.name === 'QuotaExceededError' || err.code === 22)
        ) {
          throw new LaxStorageQuotaError();
        }
        throw err;
      }
    }
    notify(stamped);
    return stamped;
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
      id: generateId(),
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
      return [...read().folders].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
    },
    getById(id: string): FolderRecord | null {
      return read().folders.find((f) => f.id === id) ?? null;
    },
    create(input: CreateFolderInput): FolderRecord {
      const trimmed = input.name.trim();
      if (!trimmed) {
        throw new Error('Folder name cannot be empty.');
      }
      let created: FolderRecord | null = null;
      mutate((db, nowIso) => {
        created = {
          id: generateId(),
          name: trimmed,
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
          updatedRecord = { ...folder, name: trimmed, updatedAt: nowIso };
          return updatedRecord;
        });
        return { ...db, folders };
      });
      if (!updatedRecord) throw new Error('Folder not found.');
      return updatedRecord;
    },
    delete(id: string): void {
      mutate((db, nowIso) => {
        const target = db.folders.find((f) => f.id === id);
        return {
          ...db,
          folders: db.folders.filter((f) => f.id !== id),
          notes: db.notes.map((note) =>
            note.folderId === id
              ? { ...note, folderId: null, updatedAt: nowIso }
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
      let items = [...read().notes];
      if (options.folderId !== undefined) {
        items = items.filter((n) => n.folderId === options.folderId);
      }
      if (options.category) {
        const targetCategory = options.category.trim().toLowerCase();
        items = items.filter(
          (n) => n.category.trim().toLowerCase() === targetCategory,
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
      return read().notes.find((n) => n.id === id) ?? null;
    },
    create(input: CreateNoteInput): NoteRecord {
      const title = input.title.trim();
      const content = input.content.trim();
      if (!title && !content) {
        throw new Error('Note must have a title or content.');
      }
      let created: NoteRecord | null = null;
      mutate((db, nowIso) => {
        created = {
          id: generateId(),
          title: title || 'Untitled Note',
          content,
          category: input.category?.trim() ?? '',
          folderId: input.folderId ?? null,
          pinned: Boolean(input.pinned),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return {
          ...db,
          notes: [created, ...db.notes],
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
        const notes = db.notes.map((note) => {
          if (note.id !== id) return note;
          updatedNote = {
            ...note,
            title:
              patch.title !== undefined
                ? patch.title.trim() || 'Untitled Note'
                : note.title,
            content:
              patch.content !== undefined ? patch.content : note.content,
            category:
              patch.category !== undefined
                ? patch.category.trim()
                : note.category,
            folderId:
              patch.folderId !== undefined ? patch.folderId : note.folderId,
            pinned: patch.pinned !== undefined ? patch.pinned : note.pinned,
            updatedAt: nowIso,
          };
          return updatedNote;
        });
        return { ...db, notes };
      });
      if (!updatedNote) throw new Error('Note not found.');
      return updatedNote;
    },
    delete(id: string): void {
      mutate((db, nowIso) => {
        const target = db.notes.find((n) => n.id === id);
        return {
          ...db,
          notes: db.notes.filter((n) => n.id !== id),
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
          id: generateId(),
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
          id: generateId(),
          role: input.role,
          content: input.content,
          relatedNoteId: input.relatedNoteId ?? null,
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

  const importJson = (jsonString: string): LaxDatabase => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonString);
    } catch {
      throw new Error('Invalid JSON backup file.');
    }
    if (!isValidLaxDatabase(parsed)) {
      throw new Error('Backup JSON does not match Lax database schema v1.');
    }
    return write(parsed);
  };

  const resetDatabase = (): LaxDatabase => {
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
    profileRepo,
    foldersRepo,
    notesRepo,
    podcastsRepo,
    chatRepo,
    notificationsRepo,
    exportJson,
    importJson,
    resetDatabase,
    subscribe,
  };
}

export const laxDb = createLaxDb();
