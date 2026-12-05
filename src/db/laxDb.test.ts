import { describe, expect, it } from 'vitest';
import { createLaxDb, LaxStorageQuotaError } from './laxDb';
import { LAX_DB_STORAGE_KEY } from './schema';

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
});
