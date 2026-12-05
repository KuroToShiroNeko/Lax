import { describe, expect, it } from 'vitest';
import { searchNotes, semanticSearchNotes } from './searchEngine';
import { VaultSearchIndex } from './vaultIndex';
import type { FolderRecord, NoteRecord } from '../types/lax';

function makeNote(i: number, overrides: Partial<NoteRecord> = {}): NoteRecord {
  return {
    id: `id-${i}`,
    title: overrides.title ?? `Note ${i}`,
    content: overrides.content ?? `General content entry number ${i}`,
    category: overrides.category ?? '',
    folderId: overrides.folderId ?? null,
    pinned: overrides.pinned ?? false,
    createdAt: overrides.createdAt ?? '2026-12-05T00:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
}

describe('searchEngine', () => {
  it('supports search operators tag:, is:task, in:, updated:, and attachment text', () => {
    const folders: FolderRecord[] = [
      {
        id: 'f-eng',
        name: 'Engineering',
        createdAt: '2026-12-05T00:00:00.000Z',
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
    ];

    const notes: NoteRecord[] = [
      makeNote(1, {
        title: 'API Migration',
        folderId: 'f-eng',
        content: 'Migrate endpoints #work/backend\n- [ ] Update schema',
        updatedAt: '2026-12-04T12:00:00.000Z',
        attachmentIds: ['att-1'],
      }),
      makeNote(2, {
        title: 'Old Journal',
        content: 'Random thoughts',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    ];

    const attachments = [
      {
        id: 'att-1',
        name: 'diagram.pdf',
        mimeType: 'application/pdf',
        size: 120,
        dataBase64: '',
        extractedText: 'postgresql replication architecture',
        createdAt: '2026-12-04T00:00:00.000Z',
        updatedAt: '2026-12-04T00:00:00.000Z',
      },
    ];

    const nowMs = new Date('2026-12-05T12:00:00.000Z').getTime();

    expect(
      searchNotes({
        notes,
        folders,
        attachments,
        rawQuery: 'tag:#work is:task in:engineering updated:7d postgresql',
        nowMs,
      }),
    ).toHaveLength(1);

    expect(
      searchNotes({
        notes,
        folders,
        attachments,
        rawQuery: 'updated:7d',
        nowMs,
      }).map((h) => h.note.id),
    ).toEqual(['id-1']);
  });

  it('performs local semantic vector search and runs under 50ms for 1,000 notes', () => {
    const thousandNotes: NoteRecord[] = Array.from({ length: 1000 }, (_, i) =>
      makeNote(i, {
        title: i === 777 ? 'Quantum Entanglement Notes' : `Topic ${i}`,
        content:
          i === 777
            ? 'Bell inequalities and photon polarization experiments.'
            : `Routine log entry ${i} discussing project scheduling and budgets.`,
      }),
    );

    const t0 = performance.now();
    const hits = searchNotes({
      notes: thousandNotes,
      folders: [],
      rawQuery: 'photon polarization',
    });
    const elapsedMs = performance.now() - t0;

    expect(hits[0]?.note.id).toBe('id-777');
    expect(elapsedMs).toBeLessThan(50);

    const semanticHits = semanticSearchNotes({
      notes: thousandNotes,
      query: 'bell photon quantum',
    });
    expect(semanticHits[0]?.note.id).toBe('id-777');
  });

  it('indexes 5,000 notes incrementally and executes indexed queries in under 50ms', () => {
    const index = new VaultSearchIndex();
    const fiveThousandNotes: NoteRecord[] = Array.from(
      { length: 5000 },
      (_, i) =>
        makeNote(i, {
          title: i === 4321 ? 'Distributed Consensus Notes' : `Log Entry ${i}`,
          content:
            i === 4321
              ? 'Raft leader election and log replication #systems/consensus\n- [ ] Verify snapshots'
              : `Daily engineering memo ${i} covering sprints and planning #ops/daily`,
          updatedAt: `2026-12-05T00:${String(i % 60).padStart(2, '0')}:00.000Z`,
        }),
    );

    index.sync(fiveThousandNotes, []);

    const t0 = performance.now();
    const hits = searchNotes({
      notes: fiveThousandNotes,
      folders: [],
      rawQuery: 'tag:#systems/consensus is:task raft replication',
      index,
    });
    const elapsedMs = performance.now() - t0;

    expect(hits.map((h) => h.note.id)).toEqual(['id-4321']);
    expect(elapsedMs).toBeLessThan(50);

    // Incremental update of 1 note
    const mutated = [...fiveThousandNotes];
    mutated[10] = makeNote(10, {
      title: 'Updated Byzantine Paper',
      content: 'PBFT consensus protocol #systems/consensus',
      updatedAt: '2026-12-05T12:00:00.000Z',
    });
    index.sync(mutated, []);

    const updatedHits = searchNotes({
      notes: mutated,
      folders: [],
      rawQuery: 'pbft consensus',
      index,
    });
    expect(updatedHits[0]?.note.id).toBe('id-10');
  });

  it('executes indexed queries sub-100ms across a 10,000-note synthetic vault', () => {
    const index = new VaultSearchIndex();
    const tenThousandNotes: NoteRecord[] = Array.from(
      { length: 10000 },
      (_, i) =>
        makeNote(i, {
          title: i === 9421 ? 'Cryptographic Audit Playbook' : `Archive ${i}`,
          content:
            i === 9421
              ? 'Zero-knowledge proofs and post-quantum lattice keys #security/crypto\n- [ ] Rotate master key'
              : `Routine chronological scratchpad note #archive/log entry ${i}`,
          updatedAt: `2026-12-05T00:${String(i % 60).padStart(2, '0')}:00.000Z`,
        }),
    );

    index.sync(tenThousandNotes, []);

    const t0 = performance.now();
    const hits = searchNotes({
      notes: tenThousandNotes,
      folders: [],
      rawQuery: 'tag:#security/crypto is:task lattice keys',
      index,
    });
    const elapsedMs = performance.now() - t0;

    expect(hits.map((h) => h.note.id)).toEqual(['id-9421']);
    expect(elapsedMs).toBeLessThan(100);
  });
});
