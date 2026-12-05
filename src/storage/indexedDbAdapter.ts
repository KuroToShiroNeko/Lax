import {
  decryptPayload,
  encryptPayload,
  isEncryptedEnvelope,
  type EncryptedEnvelope,
} from './crypto';
import type { AttachmentRecord, LaxDatabase } from '../types/lax';
import type { IVaultStorageAdapter, VaultMetaRecord } from './adapter';

const IDB_NAME = 'lax-notes-idb';
const IDB_VERSION = 2;
const STORE_KV = 'kv';
const STORE_ATTACHMENTS = 'attachments';
const KEY_MAIN_DB = 'main_db';
const KEY_VAULT_META = 'vault_meta';

/**
 * IndexedDB storage adapter using a lazily pooled connection so rapid writes
 * and attachment updates avoid repeated open/close handle thrashing.
 */
export class IndexedDbStorageAdapter implements IVaultStorageAdapter {
  readonly name = 'indexeddb';
  private pendingDbPromise: Promise<IDBDatabase | null> | null = null;

  private getConnection(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') {
      return Promise.resolve(null);
    }
    if (this.pendingDbPromise) {
      return this.pendingDbPromise;
    }

    const promise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_KV)) {
            db.createObjectStore(STORE_KV);
          }
          if (!db.objectStoreNames.contains(STORE_ATTACHMENTS)) {
            db.createObjectStore(STORE_ATTACHMENTS, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            db.close();
            this.pendingDbPromise = null;
          };
          db.onclose = () => {
            this.pendingDbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          this.pendingDbPromise = null;
          resolve(null);
        };
      } catch {
        this.pendingDbPromise = null;
        resolve(null);
      }
    });

    this.pendingDbPromise = promise;
    return promise;
  }

  private async runRead<T>(
    storeName: string,
    op: (store: IDBObjectStore) => IDBRequest,
    fallback: T,
  ): Promise<T> {
    const idb = await this.getConnection();
    if (!idb) return fallback;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(storeName, 'readonly');
        const req = op(tx.objectStore(storeName));
        req.onsuccess = () => resolve((req.result as T | undefined) ?? fallback);
        req.onerror = () => resolve(fallback);
      } catch {
        this.pendingDbPromise = null;
        resolve(fallback);
      }
    });
  }

  private async runWrite(
    storeNames: string | string[],
    op: (tx: IDBTransaction) => void,
    errorMessage: string,
    ignoreErrors = false,
  ): Promise<void> {
    const idb = await this.getConnection();
    if (!idb) return;
    return new Promise((resolve, reject) => {
      try {
        const tx = idb.transaction(storeNames, 'readwrite');
        op(tx);
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          if (ignoreErrors) resolve();
          else reject(tx.error ?? new Error(errorMessage));
        };
        tx.onabort = () => {
          if (ignoreErrors) resolve();
          else reject(tx.error ?? new Error(errorMessage));
        };
      } catch (err) {
        this.pendingDbPromise = null;
        if (ignoreErrors) resolve();
        else reject(err instanceof Error ? err : new Error(errorMessage));
      }
    });
  }

  loadVault(): Promise<string | EncryptedEnvelope | null> {
    return this.runRead<string | EncryptedEnvelope | null>(
      STORE_KV,
      (store) => store.get(KEY_MAIN_DB),
      null,
    );
  }

  saveVault(payload: string | EncryptedEnvelope): Promise<void> {
    return this.runWrite(
      STORE_KV,
      (tx) => tx.objectStore(STORE_KV).put(payload, KEY_MAIN_DB),
      'Failed to persist vault to IndexedDB.',
    );
  }

  loadVaultMeta(): Promise<VaultMetaRecord | null> {
    return this.runRead<VaultMetaRecord | null>(
      STORE_KV,
      (store) => store.get(KEY_VAULT_META),
      null,
    );
  }

  saveVaultMeta(meta: VaultMetaRecord | null): Promise<void> {
    return this.runWrite(
      STORE_KV,
      (tx) => {
        const store = tx.objectStore(STORE_KV);
        if (meta) store.put(meta, KEY_VAULT_META);
        else store.delete(KEY_VAULT_META);
      },
      'Failed to persist vault metadata.',
    );
  }

  loadAttachments(): Promise<AttachmentRecord[]> {
    return this.runRead<AttachmentRecord[]>(
      STORE_ATTACHMENTS,
      (store) => store.getAll(),
      [],
    );
  }

  saveAttachment(attachment: AttachmentRecord): Promise<void> {
    return this.runWrite(
      STORE_ATTACHMENTS,
      (tx) => tx.objectStore(STORE_ATTACHMENTS).put(attachment),
      'Failed to persist attachment to IndexedDB.',
    );
  }

  deleteAttachment(id: string): Promise<void> {
    return this.runWrite(
      STORE_ATTACHMENTS,
      (tx) => tx.objectStore(STORE_ATTACHMENTS).delete(id),
      'Failed to delete attachment from IndexedDB.',
      true,
    );
  }

  clearAttachments(): Promise<void> {
    return this.runWrite(
      STORE_ATTACHMENTS,
      (tx) => tx.objectStore(STORE_ATTACHMENTS).clear(),
      'Failed to clear attachments from IndexedDB.',
      true,
    );
  }

  clearAll(): Promise<void> {
    return this.runWrite(
      [STORE_KV, STORE_ATTACHMENTS],
      (tx) => {
        tx.objectStore(STORE_KV).clear();
        tx.objectStore(STORE_ATTACHMENTS).clear();
      },
      'Failed to clear IndexedDB stores.',
      true,
    );
  }
}

export async function serializeDatabaseForPersistence(
  db: LaxDatabase,
  encryptionKey: CryptoKey | null,
  stripAttachmentsFromVaultBlob = false,
): Promise<string> {
  const payloadObj: LaxDatabase = stripAttachmentsFromVaultBlob
    ? { ...db, attachments: [] }
    : db;
  const raw = JSON.stringify(payloadObj);
  if (!encryptionKey || !db.profile.vaultSecurity?.encryptAtRest) {
    return raw;
  }
  const envelope = await encryptPayload(raw, encryptionKey);
  return JSON.stringify(envelope);
}

export async function parsePersistedDatabase(
  rawOrEnvelope: string | EncryptedEnvelope,
  encryptionKey: CryptoKey | null,
): Promise<{ rawJson: string | null; locked: boolean }> {
  if (typeof rawOrEnvelope === 'string') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawOrEnvelope);
    } catch {
      return { rawJson: null, locked: false };
    }
    if (isEncryptedEnvelope(parsed)) {
      if (!encryptionKey) return { rawJson: null, locked: true };
      const plain = await decryptPayload(parsed, encryptionKey);
      return { rawJson: plain, locked: false };
    }
    return { rawJson: rawOrEnvelope, locked: false };
  }

  if (isEncryptedEnvelope(rawOrEnvelope)) {
    if (!encryptionKey) return { rawJson: null, locked: true };
    const plain = await decryptPayload(rawOrEnvelope, encryptionKey);
    return { rawJson: plain, locked: false };
  }

  return { rawJson: null, locked: false };
}
