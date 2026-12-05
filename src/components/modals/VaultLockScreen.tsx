import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { LaxLogo } from '../common/LaxLogo';

interface VaultLockScreenProps {
  onUnlock: (passphrase: string) => Promise<boolean>;
}

export function VaultLockScreen({ onUnlock }: VaultLockScreenProps) {
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase.trim() || checking) return;
    setChecking(true);
    setError(null);
    const ok = await onUnlock(passphrase);
    setChecking(false);
    if (!ok) {
      setError('Incorrect vault passphrase or PIN.');
    } else {
      setPassphrase('');
    }
  };

  return (
    <div className="min-h-screen w-full bg-black flex items-center justify-center p-6">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[360px] glass-folder rounded-[32px] p-7 text-center space-y-5 border border-white/10"
      >
        <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
          <LaxLogo size="md" className="w-16 h-16 rounded-[20px]" />
          <span className="absolute -bottom-1 -right-1 w-6 h-6 nav-pill-purple rounded-full flex items-center justify-center border border-black">
            <Lock className="w-3 h-3 text-white" />
          </span>
        </div>
        <div>
          <h1 className="text-lg font-semibold text-white">Lax Vault Locked</h1>
          <p className="text-xs text-zinc-500 mt-1">
            Enter your passphrase or PIN to decrypt and access your notes.
          </p>
        </div>

        {error && (
          <p className="text-xs text-red-300 bg-red-500/15 border border-red-500/30 rounded-2xl px-3 py-2">
            {error}
          </p>
        )}

        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          placeholder="Passphrase or PIN..."
          autoFocus
          className="w-full glass-pill rounded-2xl px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
        />

        <button
          type="submit"
          disabled={checking || !passphrase}
          className="w-full py-3 rounded-full nav-pill-orange text-black text-xs font-semibold disabled:opacity-40"
        >
          {checking ? 'Unlocking...' : 'Unlock Vault'}
        </button>
      </form>
    </div>
  );
}
