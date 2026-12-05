import { describe, expect, it } from 'vitest';
import { createLaxDb, LaxStorageQuotaError } from './laxDb';
import { LAX_DB_STORAGE_KEY } from './schema';
import { mergeDatabases } from '../storage/syncMerge';
import {
  decryptPayload,
  deriveKeyFromPassphrase,
  encryptPayload,
  generateSaltBase64,
} from '../storage/crypto';

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('laxDb', () => {
  it('starts completely empty with zero stock folders, notes, or profile name', () => {
    const db = createLaxDb(createMemoryStorage());
    const state = db.read();

    expect(state.profile.displayName).toBe('');
    expect(state.profile.avatarDataUrl).toBeNull();
    expect(state.folders).toEqual([]);
    expect(state.notes).toEqual([]);
    expect(state.podcasts).toEqual([]);
    expect(state.chatSessions).toEqual([]);
    expect(state.notifications).toEqual([]);
  });

  it('performs folder CRUD and unlinks notes when deleting a folder', () => {
    const db = createLaxDb(createMemoryStorage());
    const folder = db.foldersRepo.create({ name: 'Research' });
    const note = db.notesRepo.create({
      title: 'Field Notes',
      content: 'Observations',
      folderId: folder.id,
      category: 'Work',
    });

    expect(db.foldersRepo.list()).toHaveLength(1);
    const renamed = db.foldersRepo.rename(folder.id, 'Lab Research');
    expect(renamed.name).toBe('Lab Research');

    db.foldersRepo.delete(folder.id);
    expect(db.foldersRepo.list()).toHaveLength(0);
    expect(db.notesRepo.getById(note.id)?.folderId).toBeNull();
  });

  it('filters, pins, updates, and deletes notes', () => {
    const db = createLaxDb(createMemoryStorage());
    const first = db.notesRepo.create({
      title: 'Alpha',
      content: 'First entry',
      category: 'Ideas',
    });
    const second = db.notesRepo.create({
      title: 'Beta',
      content: 'Second entry',
      category: 'Journal',
      pinned: true,
    });

    const ordered = db.notesRepo.list();
    expect(ordered[0].id).toBe(second.id);

    expect(db.notesRepo.list({ category: 'ideas' })).toHaveLength(1);
    expect(db.notesRepo.list({ search: 'first' })).toHaveLength(1);
    expect(db.notesRepo.list({ pinnedOnly: true })).toHaveLength(1);

    const updated = db.notesRepo.update(first.id, { title: 'Alpha Revised' });
    expect(updated.title).toBe('Alpha Revised');

    db.notesRepo.delete(first.id);
    expect(db.notesRepo.list()).toHaveLength(1);
  });

  it('exports and imports JSON backups and recovers from corrupt storage', () => {
    const storage = createMemoryStorage({
      [LAX_DB_STORAGE_KEY]: '{not valid json',
    });
    const db = createLaxDb(storage);
    expect(db.read().notes).toEqual([]);

    db.profileRepo.update({ displayName: 'Asha' });
    db.notesRepo.create({ title: 'Backup Check', content: 'Persisted' });

    const exported = db.exportJson();
    db.resetDatabase();
    expect(db.read().notes).toHaveLength(0);

    db.importJson(exported);
    expect(db.read().profile.displayName).toBe('Asha');
    expect(db.read().notes).toHaveLength(1);
  });

  it('throws LaxStorageQuotaError when storage quota is exceeded', () => {
    const quotaStorage: Storage = {
      ...createMemoryStorage(),
      setItem() {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
    };
    const db = createLaxDb(quotaStorage);
    expect(() => db.foldersRepo.create({ name: 'Overflow' })).toThrow(
      LaxStorageQuotaError,
    );
  });

  it('tracks revision history, daily notes, deterministic merge, and AES-GCM crypto', async () => {
    const db = createLaxDb(createMemoryStorage());
    const daily = db.notesRepo.getOrCreateDailyNote('2026-12-05');
    expect(daily.title).toBe('2026-12-05');
    expect(db.notesRepo.getOrCreateDailyNote('2026-12-05').id).toBe(daily.id);

    db.notesRepo.update(daily.id, { content: 'Updated daily content' });
    const revisions = db.revisionsRepo.listForNote(daily.id);
    expect(revisions.length).toBeGreaterThanOrEqual(2);

    const merged = mergeDatabases(db.read(), {
      ...db.read(),
      notes: [
        ...db.read().notes.map((n) => ({
          ...n,
          revision: 99,
          content: 'Remote newer edit',
          updatedAt: '2026-12-06T00:00:00.000Z',
        })),
      ],
    });
    expect(merged.notes[0].content).toBe('Remote newer edit');

    const salt = generateSaltBase64();
    const key = await deriveKeyFromPassphrase('secret-pin', salt);
    const encrypted = await encryptPayload('Sensitive Note', key);
    const decrypted = await decryptPayload(encrypted, key);
    expect(decrypted).toBe('Sensitive Note');
  });

  it('serializes async adapter writes via WriteQueue so slower early writes cannot clobber newer state', async () => {
    const savedSnapshots: string[] = [];
    let callIndex = 0;

    const slowFirstAdapter = {
      name: 'mock-idb',
      async loadVault() {
        return null;
      },
      async saveVault(payload: string | { ciphertext: string }) {
        const idx = ++callIndex;
        const delay = idx === 1 ? 30 : 2;
        await new Promise((r) => setTimeout(r, delay));
        if (typeof payload === 'string') {
          const parsed = JSON.parse(payload) as {
            notes: Array<{ title: string }>;
          };
          savedSnapshots.push(parsed.notes[0]?.title ?? 'empty');
        }
      },
    };

    const db = createLaxDb(createMemoryStorage(), slowFirstAdapter);
    const created = db.notesRepo.create({ title: 'First Title', content: 'A' });
    db.notesRepo.update(created.id, { title: 'Second Title' });
    await db.flushPersistence();

    expect(savedSnapshots).toEqual(['First Title', 'Second Title']);
  });

  it('redacts AI API keys from exportJson by default and clears RAM cache on vault lock', async () => {
    const db = createLaxDb(createMemoryStorage());
    db.profileRepo.update({
      displayName: 'Kuro',
      aiProvider: {
        provider: 'gemini',
        endpoint: 'https://generativelanguage.googleapis.com/v1beta',
        apiKey: 'AIza-SUPER-SECRET',
        model: 'gemini-4-hydrogen',
      },
    });
    db.notesRepo.create({ title: 'Private Entry', content: 'Secret note body' });

    const redactedExport = JSON.parse(db.exportJson()) as {
      profile: { aiProvider: { apiKey: string } };
    };
    expect(redactedExport.profile.aiProvider.apiKey).toBe('');

    const fullExport = JSON.parse(
      db.exportJson({ includeSecrets: true }),
    ) as {
      profile: { aiProvider: { apiKey: string } };
    };
    expect(fullExport.profile.aiProvider.apiKey).toBe('AIza-SUPER-SECRET');

    await db.vaultSecurity.enable('9876', true);
    await db.flushPersistence();
    db.vaultSecurity.lock();

    expect(db.vaultSecurity.isLocked()).toBe(true);
    expect(db.read().notes).toHaveLength(0);

    const unlocked = await db.vaultSecurity.unlock('9876');
    expect(unlocked).toBe(true);
    expect(db.read().notes[0]?.title).toBe('Private Entry');
  });

  it('purges plaintext IDB attachments when enabling encryptAtRest and blocks unencrypted attachment writes afterward', async () => {
    const storedAtts = new Map<string, string>();
    const adapter = {
      name: 'mock-att-idb',
      async loadVault() {
        return null;
      },
      async saveVault() {},
      async saveAttachment(att: { id: string; dataBase64: string }) {
        storedAtts.set(att.id, att.dataBase64);
      },
      async clearAttachments() {
        storedAtts.clear();
      },
    };

    const db = createLaxDb(createMemoryStorage(), adapter);
    const first = db.attachmentsRepo.add({
      name: 'before-lock.pdf',
      mimeType: 'application/pdf',
      size: 10,
      dataBase64: 'cGxhaW50ZXh0',
    });
    await db.flushPersistence();
    expect(storedAtts.has(first.id)).toBe(true);

    await db.vaultSecurity.enable('pass-1234', true);
    await db.flushPersistence();
    expect(storedAtts.size).toBe(0);

    const second = db.attachmentsRepo.add({
      name: 'after-lock.pdf',
      mimeType: 'application/pdf',
      size: 12,
      dataBase64: 'c2VjcmV0',
    });
    await db.flushPersistence();
    expect(storedAtts.has(second.id)).toBe(false);
  });
});
