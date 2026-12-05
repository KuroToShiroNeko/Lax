import { useRef, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { zlibSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from '../components/common/AppErrorBoundary';
import { createLaxDb } from '../db/laxDb';
import { useAppEnvironment } from '../hooks/useAppEnvironment';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import {
  exportWorkspaceToZip,
  importWorkspaceFromZip,
} from '../markdown/zipWorkspace';
import { createEmptyDatabase } from '../db/schema';
import type { IVaultStorageAdapter, VaultMetaRecord } from '../storage/adapter';
import {
  generateSaltBase64,
  hashPassphraseVerifier,
  verifyPassphrase,
} from '../storage/crypto';
import {
  extractPdfTextFromBuffer,
  ingestAttachmentFile,
} from '../utils/attachments';
import { getLocalIsoDate } from '../utils/time';

describe('Audit Hardening Regression Suite', () => {
  it('formats local ISO date using local calendar fields instead of UTC', () => {
    const earlyMorningLocal = new Date(2026, 0, 5, 0, 5, 0);
    expect(getLocalIsoDate(earlyMorningLocal)).toBe('2026-01-05');
  });

  it('uses PBKDF2 v2 passphrase verifiers while keeping legacy v1 compatibility', async () => {
    const salt = generateSaltBase64();
    const verifier = await hashPassphraseVerifier('correct-horse-battery', salt);
    expect(verifier.startsWith('v2:')).toBe(true);
    expect(await verifyPassphrase('correct-horse-battery', salt, verifier)).toBe(true);
    expect(await verifyPassphrase('wrong-passphrase', salt, verifier)).toBe(false);

    // Legacy lax-vault-v1 SHA-256 format verification
    const payload = new TextEncoder().encode(`lax-vault-v1:${salt}:legacy-pass`);
    const digest = await crypto.subtle.digest('SHA-256', payload);
    const bytes = new Uint8Array(digest);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    const legacyHash = btoa(bin);
    expect(await verifyPassphrase('legacy-pass', salt, legacyHash)).toBe(true);
    expect(await verifyPassphrase('wrong-pass', salt, legacyHash)).toBe(false);
  });

  it('rejects oversized attachments before reading into WebView memory', async () => {
    const oversized = {
      name: 'huge-video.mp4',
      type: 'video/mp4',
      size: 16 * 1024 * 1024,
    } as File;

    await expect(ingestAttachmentFile(oversized)).rejects.toThrow(
      /exceeds the 15 MB/i,
    );
  });

  it('handles corrupted ZIP archives and corrupted base64 payloads gracefully', () => {
    expect(() =>
      importWorkspaceFromZip(new Uint8Array([1, 2, 3, 4])),
    ).toThrow(/Invalid or corrupted ZIP archive/);

    const db = createEmptyDatabase();
    db.attachments = [
      {
        id: 'att-1',
        name: 'broken.png',
        mimeType: 'image/png',
        size: 10,
        dataBase64: 'data:image/png;base64,!!!not-valid-base64!!!',
        extractedText: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    expect(() => exportWorkspaceToZip(db)).toThrow(/Corrupted base64/);
  });

  it('catches render exceptions in AppErrorBoundary with recovery controls', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function BrokenChild(): never {
      throw new Error('Synthetic render failure');
    }

    render(
      <AppErrorBoundary>
        <BrokenChild />
      </AppErrorBoundary>,
    );

    expect(screen.getByText('Lax hit a snag')).toBeInTheDocument();
    expect(screen.getByText('Synthetic render failure')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export Backup/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reload Lax/i })).toBeInTheDocument();
    consoleSpy.mockRestore();
  });

  it('reacts live to system color-scheme media query changes', () => {
    let matchesLight = false;
    let changeHandler: (() => void) | null = null;
    const originalMatchMedia = window.matchMedia;

    window.matchMedia = vi.fn().mockImplementation(() => ({
      get matches() {
        return matchesLight;
      },
      media: '(prefers-color-scheme: light)',
      addEventListener: (_: string, handler: () => void) => {
        changeHandler = handler;
      },
      removeEventListener: () => {
        changeHandler = null;
      },
    })) as typeof window.matchMedia;

    function Harness() {
      useAppEnvironment({
        theme: 'system',
        vaultLocked: false,
        onToggleCommandPalette: () => {},
        onOpenQuickCapture: () => {},
        onOpenDailyNote: () => {},
        onToggleShortcuts: () => {},
        onEscapeTopModal: () => {},
      });
      return null;
    }

    render(<Harness />);
    expect(document.documentElement.dataset.theme).toBe('dark');

    act(() => {
      matchesLight = true;
      changeHandler?.();
    });
    expect(document.documentElement.dataset.theme).toBe('light');

    window.matchMedia = originalMatchMedia;
  });

  it('extracts text from compressed FlateDecode PDF streams (Tj and TJ)', () => {
    const streamContent = 'BT (Compressed Lax Notes) Tj [(Offline ) -20 (Indexing)] TJ ET';
    const compressed = zlibSync(new TextEncoder().encode(streamContent));
    const header = new TextEncoder().encode(
      '%PDF-1.4\n1 0 obj\n<< /Length ' +
        compressed.length +
        ' /Filter /FlateDecode >>\nstream\n',
    );
    const footer = new TextEncoder().encode('\nendstream\nendobj\n%%EOF');
    const pdfBytes = new Uint8Array(header.length + compressed.length + footer.length);
    pdfBytes.set(header, 0);
    pdfBytes.set(compressed, header.length);
    pdfBytes.set(footer, header.length + compressed.length);

    const extracted = extractPdfTextFromBuffer(pdfBytes.buffer);
    expect(extracted).toContain('Compressed Lax Notes');
    expect(extracted).toContain('Offline Indexing');
  });

  it('unlocks encrypted vaults using adapter metadata fallback and surfaces persistence failures', async () => {
    let vaultBlob: string | null = null;
    let vaultMeta: VaultMetaRecord | null = null;
    let failWrites = false;

    const adapter: IVaultStorageAdapter = {
      name: 'memory-test',
      loadVault: async () => vaultBlob,
      saveVault: async (payload) => {
        if (failWrites) throw new Error('Simulated disk full error');
        vaultBlob = typeof payload === 'string' ? payload : JSON.stringify(payload);
      },
      loadVaultMeta: async () => vaultMeta,
      saveVaultMeta: async (meta) => {
        vaultMeta = meta;
      },
    };

    const dbApi = createLaxDb(window.localStorage, adapter);
    dbApi.notesRepo.create({ title: 'Secret Blueprint', content: 'Encrypted body' });
    await dbApi.vaultSecurity.enable('vault-secret-99', true);
    await dbApi.flushPersistence();

    expect(vaultMeta).not.toBeNull();
    expect(typeof vaultBlob).toBe('string');

    // Clear localStorage completely to simulate browser storage eviction while IDB survives
    window.localStorage.clear();
    dbApi.vaultSecurity.lock();

    const unlocked = await dbApi.vaultSecurity.unlock('vault-secret-99');
    expect(unlocked).toBe(true);
    expect(dbApi.notesRepo.list().some((n) => n.title === 'Secret Blueprint')).toBe(
      true,
    );

    const observedErrors: Array<string | null> = [];
    dbApi.subscribePersistenceError((msg) => observedErrors.push(msg));
    failWrites = true;
    dbApi.notesRepo.create({ title: 'Fails to flush', content: 'Test' });
    await dbApi.flushPersistence();
    expect(observedErrors).toContain('Simulated disk full error');
  });

  it('preserves note IDs without duplicating notes on ZIP export/re-import round-trip', () => {
    const dbApi = createLaxDb(window.localStorage, null);
    const created = dbApi.notesRepo.create({
      title: 'Roundtrip Spec',
      content: 'Initial markdown body',
    });
    const zipBytes = dbApi.exportZipBytes();
    const res = dbApi.importZipBytes(zipBytes);
    expect(res.importedNotes).toBe(1);
    const matching = dbApi.notesRepo
      .list()
      .filter((n) => n.title === 'Roundtrip Spec');
    expect(matching).toHaveLength(1);
    expect(matching[0].id).toBe(created.id);
  });

  it('traps Tab focus inside an open modal and restores focus on close', () => {
    function ModalHarness() {
      const [open, setOpen] = useState(false);
      const ref = useRef<HTMLDivElement | null>(null);
      useModalAccessibility(open, ref);

      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Trigger
          </button>
          {open && (
            <div ref={ref} role="dialog" aria-modal="true">
              <button type="button">First</button>
              <button type="button" onClick={() => setOpen(false)}>
                Last
              </button>
            </div>
          )}
        </div>
      );
    }

    render(<ModalHarness />);
    const trigger = screen.getByRole('button', { name: 'Trigger' });
    trigger.focus();
    fireEvent.click(trigger);

    const first = screen.getByRole('button', { name: 'First' });
    const last = screen.getByRole('button', { name: 'Last' });
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.click(last);
    expect(document.activeElement).toBe(trigger);
  });
});
