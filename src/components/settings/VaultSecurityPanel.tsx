import { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import type { VaultSecurityConfig } from '../../types/lax';

interface VaultSecurityPanelProps {
  security: VaultSecurityConfig | null | undefined;
  onEnableLock: (pin: string, encryptAtRest: boolean) => Promise<void>;
  onLockNow: () => void;
  onDisableLock: () => Promise<void>;
  onStatus: (message: string) => void;
  onError: (message: string) => void;
}

export function VaultSecurityPanel({
  security,
  onEnableLock,
  onLockNow,
  onDisableLock,
  onStatus,
  onError,
}: VaultSecurityPanelProps) {
  const [vaultPin, setVaultPin] = useState('');
  const [encryptAtRest, setEncryptAtRest] = useState(true);

  const handleEnableVault = async () => {
    try {
      await onEnableLock(vaultPin, encryptAtRest);
      setVaultPin('');
      onStatus(
        encryptAtRest
          ? 'Vault Lock & AES-256-GCM encryption enabled.'
          : 'Vault Lock enabled.',
      );
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Could not enable Vault Lock.',
      );
    }
  };

  return (
    <section className="space-y-3 pt-2 border-t border-white/5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
        Vault Privacy & Encryption (AES-256-GCM)
      </h3>
      {security?.enabled ? (
        <div className="glass-pill rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs text-emerald-300">
            <ShieldCheck className="w-4 h-4" />
            Vault Lock active
            {security.encryptAtRest ? ' (Encrypted at rest)' : ''}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onLockNow}
              className="py-2.5 glass-pill rounded-2xl text-xs font-medium text-white flex items-center justify-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Now
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await onDisableLock();
                  onStatus('Vault Lock disabled.');
                } catch (err) {
                  onError(
                    err instanceof Error
                      ? err.message
                      : 'Could not disable Vault Lock.',
                  );
                }
              }}
              className="py-2.5 glass-pill rounded-2xl text-xs font-medium text-red-300"
            >
              Disable Lock
            </button>
          </div>
        </div>
      ) : (
        <div className="glass-pill rounded-2xl p-4 space-y-3">
          <input
            type="password"
            value={vaultPin}
            onChange={(e) => setVaultPin(e.target.value)}
            placeholder="Set passphrase / PIN (min 4 chars)..."
            className="w-full glass-pill rounded-2xl px-3.5 py-2.5 text-xs text-white"
          />
          <label className="flex items-center gap-2 text-[11px] text-zinc-300">
            <input
              type="checkbox"
              checked={encryptAtRest}
              onChange={(e) => setEncryptAtRest(e.target.checked)}
            />
            Encrypt stored database with AES-256-GCM (E2EE at rest)
          </label>
          <button
            type="button"
            onClick={() => void handleEnableVault()}
            disabled={vaultPin.trim().length < 4}
            className="w-full py-2.5 rounded-full nav-pill-purple text-white text-xs font-semibold disabled:opacity-40"
          >
            Enable Vault Lock
          </button>
        </div>
      )}
    </section>
  );
}
