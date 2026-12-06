import {
  LAX_DB_STORAGE_KEY,
  LAX_SCHEMA_VERSION,
  createEmptyDatabase,
  isValidLaxDatabase,
  migrateDatabase,
} from './schema';
import type { LaxDatabase, NotificationRecord } from '../types/lax';
import { generateUlid } from '../utils/ulid';
import {
  IndexedDbStorageAdapter,
  parsePersistedDatabase,
  serializeDatabaseForPersistence,
} from '../storage/indexedDbAdapter';
import type { IVaultStorageAdapter } from '../storage/adapter';
import { WriteQueue } from '../storage/writeQueue';
import {
  createEncryptedIdbSentinel,
  isEncryptedEnvelope,
  isEncryptedIdbSentinel,
} from '../storage/crypto';
import { createVaultSecurityController } from './vaultSecurity';
import {
  createFoldersRepo,
  createNotesRepo,
  createProfileRepo,
} from './repos/notesRepo';
import {
  createAttachmentsRepo,
  createChatRepo,
  createNotificationsRepo,
  createPodcastsRepo,
} from './repos/collectionsRepo';
import { createTransferHandlers } from './repos/transferRepo';
import type { RepoRuntime } from './repos/types';

export type {
  CreateFolderInput,
  CreateNoteInput,
  NoteQueryOptions,
  UpdateNotePatch,
} from './repos/notesRepo';
export type {
  CreateAttachmentInput,
  CreateChatMessageInput,
  CreatePodcastInput,
} from './repos/collectionsRepo';

export class LaxStorageQuotaError extends Error {
  constructor() {
    super('Local storage quota exceeded. Export a backup or free up space.');
    this.name = 'LaxStorageQuotaError';
  }
}

type DbListener = (db: LaxDatabase) => void;
type PersistenceErrorListener = (message: string | null) => void;

function resolveDefaultStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function createLaxDb(
  storageOverride?: Storage | null,
  adapterOverride?: IVaultStorageAdapter | null,
) {
  const listeners = new Set<DbListener>();
  const persistenceListeners = new Set<PersistenceErrorListener>();
  const adapter: IVaultStorageAdapter | null =
    adapterOverride !== undefined
      ? adapterOverride
      : typeof indexedDB !== 'undefined'
        ? new IndexedDbStorageAdapter()
        : null;

  const writeQueue = new WriteQueue();
  let cachedDb: LaxDatabase | null = null;
  let activeEncryptionKey: CryptoKey | null = null;
  let vaultLocked = false;

  const getStorage = (): Storage | null => {
    if (storageOverride !== undefined) return storageOverride;
    return resolveDefaultStorage();
  };

  const readSyncFromLocalStorage = (): LaxDatabase => {
    const storage = getStorage();
    if (!storage) return createEmptyDatabase();
    try {
      const raw = storage.getItem(LAX_DB_STORAGE_KEY);
      if (!raw) return createEmptyDatabase();
      const parsed: unknown = JSON.parse(raw);
      if (isEncryptedEnvelope(parsed) || isEncryptedIdbSentinel(parsed)) {
        vaultLocked = true;
        return createEmptyDatabase();
      }
      if (!isValidLaxDatabase(parsed)) return createEmptyDatabase();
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

  const notifyPersistenceError = (message: string | null) => {
    persistenceListeners.forEach((listener) => listener(message));
  };

  const scrubPlaintextAndWriteEncryptedFallback = (
    storage: Storage | null,
    serialized: string,
  ) => {
    if (!storage) return;
    try {
      storage.setItem(LAX_DB_STORAGE_KEY, serialized);
    } catch {
      // Encrypted vault exceeded localStorage quota: never leave plaintext behind!
      try {
        storage.setItem(LAX_DB_STORAGE_KEY, createEncryptedIdbSentinel());
      } catch {
        storage.removeItem(LAX_DB_STORAGE_KEY);
      }
    }
  };

  const enqueuePersist = (snapshot: LaxDatabase) => {
    const keyForSnapshot = activeEncryptionKey;
    const useSeparateAttachments = Boolean(
      adapter?.saveAttachment && !snapshot.profile.vaultSecurity?.encryptAtRest,
    );
    return writeQueue.scheduleLatest(async () => {
      try {
        const serialized = await serializeDatabaseForPersistence(
          snapshot,
          keyForSnapshot,
          useSeparateAttachments,
        );
        if (adapter) {
          await adapter.saveVault(serialized);
        }
        const storage = getStorage();
        if (storage && snapshot.profile.vaultSecurity?.encryptAtRest) {
          scrubPlaintextAndWriteEncryptedFallback(storage, serialized);
        } else if (storage && adapter && snapshot.notes.length > 250) {
          // Large vaults avoid sync main-thread stringify; mirror best-effort in background
          try {
            storage.setItem(LAX_DB_STORAGE_KEY, serialized);
          } catch {
            // IndexedDB holds full authoritative snapshot when >5MB
          }
        }
        notifyPersistenceError(null);
      } catch (err) {
        notifyPersistenceError(
          err instanceof Error
            ? err.message
            : 'Unable to save vault changes to device storage.',
        );
      }
    });
  };

  const ensureNormalized = (db: LaxDatabase): LaxDatabase => {
    if (
      db.meta?.schemaVersion === LAX_SCHEMA_VERSION &&
      Boolean(db.meta.deviceId) &&
      Array.isArray(db.revisions) &&
      Array.isArray(db.attachments)
    ) {
      return db;
    }
    return migrateDatabase(db);
  };

  const write = (nextDb: LaxDatabase): LaxDatabase => {
    const now = new Date().toISOString();
    const migrated = ensureNormalized(nextDb);
    const stamped: LaxDatabase = {
      ...migrated,
      meta: {
        ...migrated.meta,
        updatedAt: now,
      },
    };
    cachedDb = stamped;

    const storage = getStorage();
    if (storage && stamped.profile.vaultSecurity?.encryptAtRest) {
      // Synchronously scrub any legacy unencrypted snapshot before async encrypt finishes
      try {
        const existingRaw = storage.getItem(LAX_DB_STORAGE_KEY);
        if (existingRaw) {
          const parsed: unknown = JSON.parse(existingRaw);
          if (!isEncryptedEnvelope(parsed) && !isEncryptedIdbSentinel(parsed)) {
            storage.setItem(LAX_DB_STORAGE_KEY, createEncryptedIdbSentinel());
          }
        }
      } catch {
        storage.setItem(LAX_DB_STORAGE_KEY, createEncryptedIdbSentinel());
      }
    } else if (
      storage &&
      !stamped.profile.vaultSecurity?.encryptAtRest &&
      (!adapter || stamped.notes.length <= 250)
    ) {
      const mirror: LaxDatabase = adapter?.saveAttachment
        ? { ...stamped, attachments: [] }
        : stamped;
      try {
        storage.setItem(LAX_DB_STORAGE_KEY, JSON.stringify(mirror));
        if (!adapter) {
          notifyPersistenceError(null);
        }
      } catch (err) {
        if (
          err instanceof DOMException &&
          (err.name === 'QuotaExceededError' || err.code === 22)
        ) {
          if (!adapter) {
            const quotaErr = new LaxStorageQuotaError();
            notifyPersistenceError(quotaErr.message);
            throw quotaErr;
          }
        } else {
          throw err;
        }
      }
    }

    if (adapter || stamped.profile.vaultSecurity?.encryptAtRest) {
      void enqueuePersist(stamped);
    }

    notify(stamped);
    return stamped;
  };

  const hydrateFromIndexedDb = async (): Promise<{
    db: LaxDatabase;
    locked: boolean;
  }> => {
    if (!adapter) {
      return { db: read(), locked: vaultLocked };
    }
    const idbPayload = await adapter.loadVault();
    if (!idbPayload) {
      return { db: read(), locked: vaultLocked };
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
          if (
            adapter.loadAttachments &&
            !migrated.profile.vaultSecurity?.encryptAtRest
          ) {
            const idbAtts = await adapter.loadAttachments();
            if (idbAtts.length > 0) {
              migrated.attachments = idbAtts;
            }
          }
          cachedDb = migrated;
          vaultLocked = false;
          notify(migrated);
          return { db: migrated, locked: false };
        }
      } catch {
        // Fallback to localStorage snapshot
      }
    }
    return { db: read(), locked: false };
  };

  const mutate = (
    updater: (draft: LaxDatabase, nowIso: string) => LaxDatabase,
  ): LaxDatabase => {
    const current = read();
    return write(updater(current, new Date().toISOString()));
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

  const runtime: RepoRuntime = {
    read,
    write,
    mutate,
    pushNotification,
    adapter,
    writeQueue,
  };

  const profileRepo = createProfileRepo(runtime);
  const foldersRepo = createFoldersRepo(runtime);
  const { notesRepo, revisionsRepo } = createNotesRepo(runtime);
  const attachmentsRepo = createAttachmentsRepo(runtime);
  const podcastsRepo = createPodcastsRepo(runtime);
  const chatRepo = createChatRepo(runtime);
  const notificationsRepo = createNotificationsRepo(runtime);
  const transfer = createTransferHandlers(
    runtime,
    foldersRepo,
    notesRepo,
    attachmentsRepo,
  );

  const vaultSecurity = createVaultSecurityController({
    getStorage,
    adapter,
    readCurrent: read,
    updateProfile: (patch) => profileRepo.update(patch),
    persistDatabase: (nextDb) => {
      write(nextDb);
    },
    setMemoryState: ({ cachedDb: nextDb, key, locked }) => {
      cachedDb = nextDb;
      activeEncryptionKey = key;
      vaultLocked = locked;
      if (nextDb) notify(nextDb);
    },
    getState: () => ({ key: activeEncryptionKey, locked: vaultLocked }),
    enqueueOp: (op) => writeQueue.enqueue(op),
  });

  const resetDatabase = (): LaxDatabase => {
    activeEncryptionKey = null;
    vaultLocked = false;
    getStorage()?.removeItem(`${LAX_DB_STORAGE_KEY}.salt`);
    if (adapter?.clearAll) {
      void writeQueue.enqueue(() => adapter.clearAll!());
    }
    return write(createEmptyDatabase());
  };

  const flushPersistence = (): Promise<void> => writeQueue.flush();

  const subscribe = (listener: DbListener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const subscribePersistenceError = (
    listener: PersistenceErrorListener,
  ): (() => void) => {
    persistenceListeners.add(listener);
    return () => {
      persistenceListeners.delete(listener);
    };
  };

  return {
    read,
    write,
    hydrateFromIndexedDb,
    flushPersistence,
    profileRepo,
    foldersRepo,
    notesRepo,
    revisionsRepo,
    attachmentsRepo,
    podcastsRepo,
    chatRepo,
    notificationsRepo,
    vaultSecurity,
    ...transfer,
    resetDatabase,
    subscribe,
    subscribePersistenceError,
  };
}

export const laxDb = createLaxDb();
