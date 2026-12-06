import { render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLaxDb } from '../db/laxDb';
import { LAX_DB_STORAGE_KEY } from '../db/schema';
import type { IVaultStorageAdapter } from '../storage/adapter';
import { WriteQueue } from '../storage/writeQueue';
import {
  extractTasksFromNote,
  extractUnlinkedMentions,
  extractWikilinks,
  linkUnlinkedMentionInContent,
} from '../markdown/parsers';
import { WindowedList } from '../components/common/WindowedList';
import { LaxDbProvider, useLaxDb } from '../context/LaxDbContext';
import { NoteEditorModal } from '../components/modals/NoteEditorModal';
import { VaultSearchIndex } from '../search/vaultIndex';
import { searchNotes } from '../search/searchEngine';
import type { NoteRecord } from '../types/lax';

function createMemoryAdapter(): IVaultStorageAdapter & {
  vaultPayload: string | null;
} {
  let vaultPayload: string | null = null;
  let meta: { salt: string; verifierHash: string } | null = null;
  const atts = new Map<string, any>();

  return {
    name: 'memory-test',
    get vaultPayload() {
      return vaultPayload;
    },
    set vaultPayload(val: string | null) {
      vaultPayload = val;
    },
    async loadVault() {
      return vaultPayload;
    },
    async saveVault(payload) {
      vaultPayload = typeof payload === 'string' ? payload : JSON.stringify(payload);
    },
    async loadVaultMeta() {
      return meta;
    },
    async saveVaultMeta(next) {
      meta = next;
    },
    async loadAttachments() {
      return Array.from(atts.values());
    },
    async saveAttachment(att) {
      atts.set(att.id, att);
    },
    async deleteAttachment(id) {
      atts.delete(id);
    },
    async clearAttachments() {
      atts.clear();
    },
    async clearAll() {
      vaultPayload = null;
      meta = null;
      atts.clear();
    },
  };
}

describe('Re-Implementation Gate Verification Suite (v1.2.5)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('scrubs plaintext from localStorage when E2EE exceeds quota and locks/unlocks safely via IDB', async () => {
    const map = new Map<string, string>();
    const quotaLimitedStorage = {
      get length() {
        return map.size;
      },
      clear: () => map.clear(),
      getItem: (k: string) => map.get(k) ?? null,
      key: (i: number) => Array.from(map.keys())[i] ?? null,
      removeItem: (k: string) => map.delete(k),
      setItem: (k: string, v: string) => {
        // Simulate 5MB-style ceiling triggered on full encrypted payload (> 450 bytes)
        if (k === LAX_DB_STORAGE_KEY && v.includes('"ciphertext"')) {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        map.set(k, v);
      },
    } as unknown as Storage;

    const adapter = createMemoryAdapter();
    const db1 = createLaxDb(quotaLimitedStorage, adapter);
    db1.notesRepo.create({
      title: 'Top Secret Note',
      content: 'Confidential secret phrase XYZ123',
    });
    expect(quotaLimitedStorage.getItem(LAX_DB_STORAGE_KEY)).toContain('Top Secret Note');

    await db1.vaultSecurity.enable('strongpass', true);
    await db1.flushPersistence();

    const storedAfterE2ee = quotaLimitedStorage.getItem(LAX_DB_STORAGE_KEY) ?? '';
    expect(storedAfterE2ee).not.toContain('Top Secret Note');
    expect(storedAfterE2ee).not.toContain('XYZ123');
    expect(storedAfterE2ee).toContain('"idbOnly":true');
    expect(adapter.vaultPayload).toContain('"ciphertext"');

    // Simulate cold restart against the same storage + adapter
    const db2 = createLaxDb(quotaLimitedStorage, adapter);
    const hydrated = await db2.hydrateFromIndexedDb();
    expect(hydrated.locked).toBe(true);
    expect(db2.vaultSecurity.isLocked()).toBe(true);

    const unlocked = await db2.vaultSecurity.unlock('strongpass');
    expect(unlocked).toBe(true);
    expect(db2.notesRepo.list().some((n) => n.title === 'Top Secret Note')).toBe(
      true,
    );
  });

  it('coalesces burst snapshot writes via WriteQueue.scheduleLatest without dropping the newest value', async () => {
    const queue = new WriteQueue();
    const executed: number[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((res) => {
      releaseFirst = res;
    });

    const p1 = queue.scheduleLatest(async () => {
      await firstGate;
      executed.push(1);
    });
    const p2 = queue.scheduleLatest(async () => {
      executed.push(2);
    });
    const p3 = queue.scheduleLatest(async () => {
      executed.push(3);
    });
    const p4 = queue.scheduleLatest(async () => {
      executed.push(4);
    });

    releaseFirst();
    await Promise.all([p1, p2, p3, p4]);
    await queue.flush();

    expect(executed).toEqual([1, 4]);
  });

  it('prevents fenced/inline code blocks from polluting tasks, wikilinks, and unlinked mention linking', () => {
    const now = new Date().toISOString();
    const note: NoteRecord = {
      id: 'n1',
      title: 'Docs',
      content: [
        'Real task:',
        '- [ ] Ship v1.2.5 !high',
        'Real link [[Project Alpha]] and mention Roadmap.',
        '',
        '```markdown',
        '- [ ] Fake task inside code',
        '[[Fake Code Link]] and Roadmap inside fence',
        '```',
        'Inline `- [ ] inline fake` and `Roadmap` span.',
      ].join('\n'),
      category: '',
      folderId: null,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    const roadmapNote: NoteRecord = {
      id: 'n2',
      title: 'Roadmap',
      content: 'Target',
      category: '',
      folderId: null,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };

    const tasks = extractTasksFromNote(note);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].text).toBe('Ship v1.2.5');

    const links = extractWikilinks(note.content);
    expect(links.map((l) => l.target)).toEqual(['Project Alpha']);

    const mentions = extractUnlinkedMentions(roadmapNote, [note, roadmapNote]);
    expect(mentions).toHaveLength(1);
    expect(mentions[0].lineNumber).toBe(3);

    const linked = linkUnlinkedMentionInContent(note.content, 'Roadmap');
    expect(linked).toContain('and mention [[Roadmap]].');
    expect(linked).toContain('[[Fake Code Link]] and Roadmap inside fence');
    expect(linked).toContain('`Roadmap` span.');
  });

  it('preserves revealed WindowedList items when list shrinks by completing tasks', () => {
    const makeItems = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ id: `t-${i}`, label: `Task ${i}` }));

    const { rerender } = render(
      <WindowedList
        items={makeItems(60)}
        initialCount={20}
        batchSize={30}
        keyExtractor={(it) => it.id}
        renderItem={(it) => <div>{it.label}</div>}
      />,
    );

    expect(screen.queryByText('Task 45')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Load more/i }));
    expect(screen.getByText('Task 45')).toBeInTheDocument();

    // Simulate completing Task 0 (items count drops 60 -> 59)
    rerender(
      <WindowedList
        items={makeItems(59)}
        initialCount={20}
        batchSize={30}
        keyExtractor={(it) => it.id}
        renderItem={(it) => <div>{it.label}</div>}
      />,
    );

    expect(screen.getByText('Task 45')).toBeInTheDocument();
  });

  it('keeps active quick-append text intact when cancelling Discard dialog in NoteEditorModal', () => {
    const now = new Date().toISOString();
    const note: NoteRecord = {
      id: 'n-dirty',
      title: 'Draft',
      content: '# Header',
      category: '',
      folderId: null,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    const onClose = vi.fn();

    function Wrapper() {
      const { activeFolders } = useLaxDb();
      return (
        <NoteEditorModal
          open
          note={note}
          folders={activeFolders}
          onClose={onClose}
          onSave={vi.fn()}
        />
      );
    }

    render(
      <LaxDbProvider>
        <Wrapper />
      </LaxDbProvider>,
    );

    const appendBox = screen.getByPlaceholderText(/Write next block/i);
    fireEvent.change(appendBox, { target: { value: 'Unsaved line' } });

    fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));
    expect(screen.getByText(/Discard unsaved changes\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Keep Editing' }));
    expect(screen.queryByText(/Discard unsaved changes\?/i)).not.toBeInTheDocument();
    expect(
      (screen.getByPlaceholderText(/Write next block/i) as HTMLTextAreaElement)
        .value,
    ).toBe('Unsaved line');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('indexes and searches 5,000 notes quickly using VaultSearchIndex', () => {
    const notes: NoteRecord[] = Array.from({ length: 5000 }, (_, i) => ({
      id: `note-${i}`,
      title: i === 4242 ? 'Needle Quantum Note' : `Daily Log ${i}`,
      content:
        i === 4242
          ? 'Detailed notes on #physics and quantum entanglement'
          : `Routine log entry number ${i} with #daily status`,
      category: i === 4242 ? 'Science' : 'Daily',
      folderId: null,
      pinned: i === 4242,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    }));

    const t0 = performance.now();
    const index = new VaultSearchIndex();
    index.sync(notes, [], []);
    const hits = searchNotes({
      notes,
      folders: [],
      rawQuery: 'quantum tag:#physics',
      index,
    });
    const elapsedMs = performance.now() - t0;

    expect(hits).toHaveLength(1);
    expect(hits[0].note.id).toBe('note-4242');
    expect(elapsedMs).toBeLessThan(2000);
  });
});
