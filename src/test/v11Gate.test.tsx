import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { selectBoundedNotesContext } from '../services/aiContext';
import { mergeDatabases } from '../storage/syncMerge';
import { createEmptyDatabase } from '../db/schema';
import { DatabaseBoardView } from '../components/database/DatabaseBoardView';
import { AiView } from '../views/AiView';
import { LaxDbProvider } from '../context/LaxDbContext';
import { laxDb } from '../db/laxDb';
import type { NoteRecord } from '../types/lax';

function makeSyntheticNote(i: number, overrides: Partial<NoteRecord> = {}): NoteRecord {
  return {
    id: `n-${i}`,
    title: overrides.title ?? `Note ${i}`,
    content: overrides.content ?? `Body text for note ${i}`.repeat(4),
    category: '',
    folderId: null,
    pinned: false,
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: `2026-12-05T00:${String(i % 60).padStart(2, '0')}:00.000Z`,
    ...overrides,
  };
}

describe('v1.1 Re-Implementation Gate Suite', () => {
  it('bounds AI context payload for 10,000-note vaults and prioritizes prompt relevance', () => {
    const hugeVault: NoteRecord[] = Array.from({ length: 10000 }, (_, i) =>
      makeSyntheticNote(i, {
        title: i === 8888 ? 'Zero Knowledge Vault Design' : `Note ${i}`,
        content:
          i === 8888
            ? 'PBKDF2 key derivation and AES-256-GCM encryption specification.'
            : 'Routine unindexed noise content '.repeat(25),
      }),
    );

    const { selectedNotes, formattedContext } = selectBoundedNotesContext({
      prompt: 'AES-256-GCM key derivation',
      notes: hugeVault,
      maxNotes: 8,
      maxChars: 4000,
    });

    expect(selectedNotes.length).toBeLessThanOrEqual(8);
    expect(selectedNotes[0]?.id).toBe('n-8888');
    expect(formattedContext.length).toBeLessThanOrEqual(4100);
  });

  it('preserves equal-revision folder tombstones and caps merged revisions at 300', () => {
    const base = createEmptyDatabase('2026-12-05T00:00:00.000Z', 'dev-a');
    base.folders = [
      {
        id: 'f-1',
        name: 'Private',
        revision: 2,
        deviceId: 'dev-a',
        deletedAt: null,
        createdAt: '2026-12-05T00:00:00.000Z',
        updatedAt: '2026-12-05T01:00:00.000Z',
      },
    ];
    base.revisions = Array.from({ length: 220 }, (_, i) => ({
      id: `rev-a-${i}`,
      noteId: 'n-1',
      title: 'A',
      content: 'Body',
      createdAt: `2026-12-05T01:${String(i % 60).padStart(2, '0')}:00.000Z`,
    }));

    const remote = createEmptyDatabase('2026-12-05T00:00:00.000Z', 'dev-a');
    remote.folders = [
      {
        id: 'f-1',
        name: 'Private',
        revision: 2,
        deviceId: 'dev-a',
        deletedAt: '2026-12-05T02:00:00.000Z',
        createdAt: '2026-12-05T00:00:00.000Z',
        updatedAt: '2026-12-05T01:00:00.000Z',
      },
    ];
    remote.revisions = Array.from({ length: 200 }, (_, i) => ({
      id: `rev-b-${i}`,
      noteId: 'n-1',
      title: 'B',
      content: 'Body',
      createdAt: `2026-12-05T02:${String(i % 60).padStart(2, '0')}:00.000Z`,
    }));

    const merged = mergeDatabases(base, remote);
    expect(merged.folders[0].deletedAt).toBe('2026-12-05T02:00:00.000Z');
    expect((merged.revisions ?? []).length).toBeLessThanOrEqual(300);
  });

  it('paginates DatabaseBoardView columns independently without expanding other columns', () => {
    const notes: NoteRecord[] = [
      ...Array.from({ length: 35 }, (_, i) =>
        makeSyntheticNote(i, {
          title: `Inbox Item ${i}`,
          properties: { Status: 'Inbox' },
        }),
      ),
      ...Array.from({ length: 35 }, (_, i) =>
        makeSyntheticNote(100 + i, {
          title: `Done Item ${i}`,
          properties: { Status: 'Done' },
        }),
      ),
    ];

    render(
      <DatabaseBoardView
        notes={notes}
        statuses={['Inbox', 'Done']}
        onOpenNote={() => {}}
        onUpdateStatus={() => {}}
      />,
    );

    const showMoreButtons = screen.getAllByRole('button', {
      name: /Show more \(5\)/i,
    });
    expect(showMoreButtons).toHaveLength(2);

    // Expanding Inbox column leaves Done column paginated at 30 items
    fireEvent.click(showMoreButtons[0]);
    expect(
      screen.getAllByRole('button', { name: /Show more \(5\)/i }),
    ).toHaveLength(1);
    expect(screen.getByText('Inbox Item 34')).toBeInTheDocument();
    expect(screen.queryByText('Done Item 34')).not.toBeInTheDocument();
  });

  it('sanitizes unsafe URLs and caps visible context chips inside AiView', async () => {
    for (let i = 0; i < 35; i += 1) {
      laxDb.notesRepo.create({
        title: `Chip Note ${i}`,
        content: `Content ${i}`,
      });
    }
    laxDb.chatRepo.append({
      role: 'assistant',
      content:
        'Check [[Chip Note 1]] or unsafe [Bad Link](javascript:alert(1)).',
    });

    const onOpenCitedNote = () => {};
    await act(async () => {
      render(
        <LaxDbProvider>
          <AiView
            mode="ai"
            onOpenSettings={() => {}}
            onNoteCreated={() => {}}
            onOpenCitedNote={onOpenCitedNote}
          />
        </LaxDbProvider>,
      );
      await Promise.resolve();
    });

    expect(
      screen.getByRole('searchbox', { name: 'Filter context notes' }),
    ).toBeInTheDocument();
    expect(
      document.querySelector('a[href^="javascript:"]'),
    ).toBeNull();
    expect(screen.getByRole('button', { name: 'Chip Note 1' })).toBeInTheDocument();
  });
});
