import { describe, expect, it } from 'vitest';
import { searchNotes, semanticSearchNotes } from './searchEngine';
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
});
