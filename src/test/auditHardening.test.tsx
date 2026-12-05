import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from '../components/common/AppErrorBoundary';
import { useAppEnvironment } from '../hooks/useAppEnvironment';
import {
  exportWorkspaceToZip,
  importWorkspaceFromZip,
} from '../markdown/zipWorkspace';
import { createEmptyDatabase } from '../db/schema';
import {
  generateSaltBase64,
  hashPassphraseVerifier,
  verifyPassphrase,
} from '../storage/crypto';
import { ingestAttachmentFile } from '../utils/attachments';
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
});
