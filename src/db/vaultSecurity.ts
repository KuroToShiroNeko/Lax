import {
  deriveKeyFromPassphrase,
  generateSaltBase64,
  hashPassphraseVerifier,
  isEncryptedEnvelope,
  verifyPassphrase,
} from '../storage/crypto';
import {
  isValidLaxDatabase,
  LAX_DB_STORAGE_KEY,
  migrateDatabase,
} from './schema';
import { parsePersistedDatabase } from '../storage/indexedDbAdapter';
import type { IVaultStorageAdapter } from '../storage/adapter';
import type { LaxDatabase, UserProfile } from '../types/lax';

export interface VaultSecurityDeps {
  getStorage: () => Storage | null;
  adapter: IVaultStorageAdapter | null;
  readCurrent: () => LaxDatabase;
  updateProfile: (patch: Partial<UserProfile>) => void;
  setMemoryState: (next: {
    cachedDb: LaxDatabase | null;
    key: CryptoKey | null;
    locked: boolean;
  }) => void;
  getState: () => {
    key: CryptoKey | null;
    locked: boolean;
  };
  enqueueOp?: (op: () => Promise<void>) => Promise<void>;
}

export function createVaultSecurityController(deps: VaultSecurityDeps) {
  const saltKey = `${LAX_DB_STORAGE_KEY}.salt`;

  return {
    isLocked(): boolean {
      return deps.getState().locked;
    },

    async enable(passphrase: string, encryptAtRest = true): Promise<void> {
      const trimmed = passphrase.trim();
      if (trimmed.length < 4) {
        throw new Error('Passphrase/PIN must be at least 4 characters.');
      }
      const salt = generateSaltBase64();
      const verifierHash = await hashPassphraseVerifier(trimmed, salt);
      deps
        .getStorage()
        ?.setItem(saltKey, JSON.stringify({ salt, verifierHash }));

      const key = encryptAtRest
        ? await deriveKeyFromPassphrase(trimmed, salt)
        : null;

      deps.setMemoryState({
        cachedDb: deps.readCurrent(),
        key,
        locked: false,
      });

      deps.updateProfile({
        vaultSecurity: {
          enabled: true,
          salt,
          verifierHash,
          encryptAtRest,
        },
      });

      if (encryptAtRest && deps.adapter?.clearAttachments) {
        const clear = () => deps.adapter!.clearAttachments!();
        if (deps.enqueueOp) {
          void deps.enqueueOp(clear);
        } else {
          await clear();
        }
      }
    },

    async unlock(passphrase: string): Promise<boolean> {
      const adapterPayload = deps.adapter
        ? await deps.adapter.loadVault()
        : null;
      const localRaw = deps.getStorage()?.getItem(LAX_DB_STORAGE_KEY) ?? null;
      const rawCandidate = adapterPayload ?? localRaw;

      const current = deps.readCurrent();
      const currentSec = current.profile.vaultSecurity;
      if (currentSec?.enabled && !isEncryptedEnvelope(rawCandidate)) {
        const ok = await verifyPassphrase(
          passphrase,
          currentSec.salt,
          currentSec.verifierHash,
        );
        if (!ok) return false;
        const key = currentSec.encryptAtRest
          ? await deriveKeyFromPassphrase(passphrase, currentSec.salt)
          : null;
        deps.setMemoryState({ cachedDb: current, key, locked: false });
        return true;
      }

      const storedSalt = deps.getStorage()?.getItem(saltKey);
      if (!storedSalt || !rawCandidate) return false;
      try {
        const { salt, verifierHash } = JSON.parse(storedSalt) as {
          salt: string;
          verifierHash: string;
        };
        const ok = await verifyPassphrase(passphrase, salt, verifierHash);
        if (!ok) return false;

        const key = await deriveKeyFromPassphrase(passphrase, salt);
        const res = await parsePersistedDatabase(rawCandidate, key);
        if (res.rawJson) {
          const parsed = JSON.parse(res.rawJson);
          if (isValidLaxDatabase(parsed)) {
            const migrated = migrateDatabase(parsed);
            deps.setMemoryState({ cachedDb: migrated, key, locked: false });
            return true;
          }
        }
      } catch {
        return false;
      }
      return false;
    },

    lock(): void {
      const current = deps.readCurrent();
      const sec = current.profile.vaultSecurity;
      if (sec?.enabled) {
        deps
          .getStorage()
          ?.setItem(
            saltKey,
            JSON.stringify({ salt: sec.salt, verifierHash: sec.verifierHash }),
          );
        // Wipe decrypted DB and encryption key from RAM on lock
        deps.setMemoryState({ cachedDb: null, key: null, locked: true });
      }
    },

    disable(): void {
      const current = deps.readCurrent();
      deps.getStorage()?.removeItem(saltKey);
      deps.setMemoryState({ cachedDb: current, key: null, locked: false });
      deps.updateProfile({ vaultSecurity: null });
    },
  };
}
