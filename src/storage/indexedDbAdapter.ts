import {
  decryptPayload,
  encryptPayload,
  isEncryptedEnvelope,
  type EncryptedEnvelope,
} from './crypto';
import type { LaxDatabase } from '../types/lax';

const IDB_NAME = 'lax-notes-idb';
const IDB_VERSION = 1;
const STORE_KV = 'kv';
const KEY_MAIN_DB = 'main_db';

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
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readFromIndexedDb(): Promise<string | EncryptedEnvelope | null> {
  const idb = await openIdb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(STORE_KV, 'readonly');
      const store = tx.objectStore(STORE_KV);
      const req = store.get(KEY_MAIN_DB);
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

export async function writeToIndexedDb(
  payload: string | EncryptedEnvelope,
): Promise<boolean> {
  const idb = await openIdb();
  if (!idb) return false;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      store.put(payload, KEY_MAIN_DB);
      tx.oncomplete = () => {
        idb.close();
        resolve(true);
      };
      tx.onerror = () => {
        idb.close();
        resolve(false);
      };
    } catch {
      idb.close();
      resolve(false);
    }
  });
}

export async function serializeDatabaseForPersistence(
  db: LaxDatabase,
  encryptionKey: CryptoKey | null,
): Promise<string> {
  const raw = JSON.stringify(db);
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
