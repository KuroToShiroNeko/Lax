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

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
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
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export class IndexedDbStorageAdapter implements IVaultStorageAdapter {
  readonly name = 'indexeddb';

  async loadVault(): Promise<string | EncryptedEnvelope | null> {
    const idb = await openIdb();
    if (!idb) return null;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(STORE_KV, 'readonly');
        const req = tx.objectStore(STORE_KV).get(KEY_MAIN_DB);
        req.onsuccess = () => {
          idb.close();
          resolve((req.result as string | EncryptedEnvelope | undefined) ?? null);
        };
        req.onerror = () => {
          idb.close();
          resolve(null);
        };
      } catch {
        idb.close();
        resolve(null);
      }
    });
  }

  async saveVault(payload: string | EncryptedEnvelope): Promise<void> {
    const idb = await openIdb();
    if (!idb) return;
    return new Promise((resolve, reject) => {
      try {
        const tx = idb.transaction(STORE_KV, 'readwrite');
        tx.objectStore(STORE_KV).put(payload, KEY_MAIN_DB);
        tx.oncomplete = () => {
          idb.close();
          resolve();
        };
        tx.onerror = () => {
          idb.close();
          reject(tx.error ?? new Error('Failed to persist vault to IndexedDB.'));
        };
        tx.onabort = () => {
          idb.close();
          reject(tx.error ?? new Error('IndexedDB vault write aborted.'));
        };
      } catch (err) {
        idb.close();
        reject(
          err instanceof Error
            ? err
            : new Error('Failed to persist vault to IndexedDB.'),
        );
      }
    });
  }

  async loadVaultMeta(): Promise<VaultMetaRecord | null> {
    const idb = await openIdb();
    if (!idb) return null;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(STORE_KV, 'readonly');
        const req = tx.objectStore(STORE_KV).get(KEY_VAULT_META);
        req.onsuccess = () => {
          idb.close();
          resolve((req.result as VaultMetaRecord | undefined) ?? null);
        };
        req.onerror = () => {
          idb.close();
          resolve(null);
        };
      } catch {
        idb.close();
        resolve(null);
      }
    });
  }

  async saveVaultMeta(meta: VaultMetaRecord | null): Promise<void> {
    const idb = await openIdb();
    if (!idb) return;
    return new Promise((resolve, reject) => {
      try {
        const tx = idb.transaction(STORE_KV, 'readwrite');
        if (meta) {
          tx.objectStore(STORE_KV).put(meta, KEY_VAULT_META);
        } else {
          tx.objectStore(STORE_KV).delete(KEY_VAULT_META);
        }
        tx.oncomplete = () => {
          idb.close();
          resolve();
        };
        tx.onerror = () => {
          idb.close();
          reject(tx.error ?? new Error('Failed to persist vault metadata.'));
        };
      } catch (err) {
        idb.close();
        reject(
          err instanceof Error
            ? err
            : new Error('Failed to persist vault metadata.'),
        );
      }
    });
  }

  async loadAttachments(): Promise<AttachmentRecord[]> {
    const idb = await openIdb();
    if (!idb) return [];
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(STORE_ATTACHMENTS, 'readonly');
        const req = tx.objectStore(STORE_ATTACHMENTS).getAll();
        req.onsuccess = () => {
          idb.close();
          resolve((req.result as AttachmentRecord[] | undefined) ?? []);
        };
        req.onerror = () => {
          idb.close();
          resolve([]);
        };
      } catch {
        idb.close();
        resolve([]);
      }
    });
  }

  async saveAttachment(attachment: AttachmentRecord): Promise<void> {
    const idb = await openIdb();
    if (!idb) return;
    return new Promise((resolve, reject) => {
      try {
        const tx = idb.transaction(STORE_ATTACHMENTS, 'readwrite');
        tx.objectStore(STORE_ATTACHMENTS).put(attachment);
        tx.oncomplete = () => {
          idb.close();
          resolve();
        };
        tx.onerror = () => {
          idb.close();
          reject(tx.error ?? new Error('Failed to persist attachment to IndexedDB.'));
        };
      } catch (err) {
        idb.close();
        reject(
          err instanceof Error
            ? err
            : new Error('Failed to persist attachment to IndexedDB.'),
        );
      }
    });
  }

  async deleteAttachment(id: string): Promise<void> {
    const idb = await openIdb();
    if (!idb) return;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(STORE_ATTACHMENTS, 'readwrite');
        tx.objectStore(STORE_ATTACHMENTS).delete(id);
        tx.oncomplete = () => {
          idb.close();
          resolve();
        };
        tx.onerror = () => {
          idb.close();
          resolve();
        };
      } catch {
        idb.close();
        resolve();
      }
    });
  }

  async clearAttachments(): Promise<void> {
    const idb = await openIdb();
    if (!idb) return;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(STORE_ATTACHMENTS, 'readwrite');
        tx.objectStore(STORE_ATTACHMENTS).clear();
        tx.oncomplete = () => {
          idb.close();
          resolve();
        };
        tx.onerror = () => {
          idb.close();
          resolve();
        };
      } catch {
        idb.close();
        resolve();
      }
    });
  }

  async clearAll(): Promise<void> {
    const idb = await openIdb();
    if (!idb) return;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction([STORE_KV, STORE_ATTACHMENTS], 'readwrite');
        tx.objectStore(STORE_KV).clear();
        tx.objectStore(STORE_ATTACHMENTS).clear();
        tx.oncomplete = () => {
          idb.close();
          resolve();
        };
        tx.onerror = () => {
          idb.close();
          resolve();
        };
      } catch {
        idb.close();
        resolve();
      }
    });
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
