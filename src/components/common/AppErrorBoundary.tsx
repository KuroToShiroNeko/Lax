import React from 'react';
import { AlertTriangle, Download, RotateCcw } from 'lucide-react';
import { LAX_DB_STORAGE_KEY } from '../../db/schema';
import { downloadBlob } from '../../utils/download';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
  backupNotice: string | null;
}

function isEncryptedEnvelopeJson(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    return Boolean(
      parsed &&
        typeof parsed === 'object' &&
        parsed.v === 1 &&
        parsed.alg === 'AES-256-GCM',
    );
  } catch {
    return false;
  }
}

/**
 * Top-level React error boundary preventing white/black screens of death and
 * allowing users to export raw storage state even after a render failure.
 */
export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    message: '',
    backupNotice: null,
  };

  static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    let backupNotice: string | null = null;
    try {
      const localRaw = window.localStorage.getItem(LAX_DB_STORAGE_KEY);
      if (isEncryptedEnvelopeJson(localRaw)) {
        backupNotice =
          'Vault Lock AES-256-GCM encryption is active: emergency backup exports an encrypted envelope (not directly accepted by standard JSON import until decrypted with your passphrase).';
      }
    } catch {
      // Ignore storage inspection failures
    }
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
      backupNotice,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Lax UI boundary caught an error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleEmergencyBackup = async () => {
    try {
      let exported = window.localStorage.getItem(LAX_DB_STORAGE_KEY);
      if (typeof indexedDB !== 'undefined') {
        const idbJson = await new Promise<string | null>((resolve) => {
          try {
            const req = indexedDB.open('lax-notes-idb', 2);
            req.onsuccess = () => {
              const idb = req.result;
              try {
                const tx = idb.transaction(
                  idb.objectStoreNames.contains('attachments')
                    ? ['kv', 'attachments']
                    : ['kv'],
                  'readonly',
                );
                const mainReq = tx.objectStore('kv').get('main_db');
                const attReq = idb.objectStoreNames.contains('attachments')
                  ? tx.objectStore('attachments').getAll()
                  : null;
                tx.oncomplete = () => {
                  const main = mainReq.result;
                  idb.close();
                  if (typeof main === 'string') {
                    try {
                      const obj = JSON.parse(main);
                      if (
                        obj &&
                        typeof obj === 'object' &&
                        attReq?.result &&
                        Array.isArray(attReq.result) &&
                        attReq.result.length > 0 &&
                        (!Array.isArray(obj.attachments) ||
                          obj.attachments.length === 0)
                      ) {
                        obj.attachments = attReq.result;
                      }
                      resolve(JSON.stringify(obj, null, 2));
                      return;
                    } catch {
                      resolve(main);
                      return;
                    }
                  }
                  resolve(main ? JSON.stringify(main) : null);
                };
                tx.onerror = () => {
                  idb.close();
                  resolve(null);
                };
              } catch {
                idb.close();
                resolve(null);
              }
            };
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        });
        if (idbJson) exported = idbJson;
      }

      const encrypted = isEncryptedEnvelopeJson(exported);
      this.setState({
        backupNotice: encrypted
          ? 'Exported AES-256-GCM encrypted Vault Lock envelope. Because data is encrypted at rest, import requires unlocking with your Vault passphrase rather than plain JSON import.'
          : 'Exported plaintext JSON emergency backup.',
      });

      downloadBlob(
        new Blob([exported ?? '{}'], { type: 'application/json' }),
        encrypted
          ? `lax-encrypted-emergency-backup-${Date.now()}.json`
          : `lax-emergency-backup-${Date.now()}.json`,
      );
    } catch {
      // Ignore storage access errors in restricted webviews
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        aria-live="assertive"
        className="min-h-screen w-full bg-black text-white flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md rounded-[28px] border border-white/15 bg-zinc-950 p-6 space-y-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-500/15 border border-red-400/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-red-400" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">Lax hit a snag</h1>
              <p className="text-xs text-zinc-400">
                Your notes remain safely saved in local storage.
              </p>
            </div>
          </div>

          <p className="text-xs text-zinc-300 bg-white/5 border border-white/10 rounded-2xl px-3.5 py-2.5 break-words">
            {this.state.message}
          </p>

          {this.state.backupNotice && (
            <p className="text-xs text-amber-200 bg-amber-500/15 border border-amber-400/30 rounded-2xl px-3.5 py-2.5 break-words">
              {this.state.backupNotice}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleEmergencyBackup}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full glass-pill text-xs font-medium text-white"
            >
              <Download className="w-3.5 h-3.5" />
              Export Backup
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full nav-pill-orange text-black text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload Lax
            </button>
          </div>
        </div>
      </div>
    );
  }
}
