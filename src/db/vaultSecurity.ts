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
  persistDatabase?: (db: LaxDatabase) => void;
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

function payloadRepresentsEncryptedEnvelope(candidate: unknown): boolean {
  if (isEncryptedEnvelope(candidate)) return true;
  if (typeof candidate !== 'string') return false;
  try {
    return isEncryptedEnvelope(JSON.parse(candidate));
  } catch {
    return false;
  }
}

export function createVaultSecurityController(deps: VaultSecurityDeps) {
  const saltKey = `${LAX_DB_STORAGE_KEY}.salt`;

  const persistMeta = (meta: { salt: string; verifierHash: string } | null) => {
    if (meta) {
      deps.getStorage()?.setItem(saltKey, JSON.stringify(meta));
    } else {
      deps.getStorage()?.removeItem(saltKey);
    }
    if (deps.adapter?.saveVaultMeta) {
      const saveOp = () => deps.adapter!.saveVaultMeta!(meta);
      if (deps.enqueueOp) {
        void deps.enqueueOp(saveOp);
      } else {
        void saveOp();
      }
    }
  };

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
      persistMeta({ salt, verifierHash });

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
      const candidatePass = passphrase.trim();
      if (!candidatePass) return false;

      const adapterPayload = deps.adapter
        ? await deps.adapter.loadVault()
        : null;
      const localRaw = deps.getStorage()?.getItem(LAX_DB_STORAGE_KEY) ?? null;
      const rawCandidate = adapterPayload ?? localRaw;

      const current = deps.readCurrent();
      const currentSec = current.profile.vaultSecurity;
      if (
        currentSec?.enabled &&
        !payloadRepresentsEncryptedEnvelope(rawCandidate)
      ) {
        const ok =
          (await verifyPassphrase(
            candidatePass,
            currentSec.salt,
            currentSec.verifierHash,
          )) ||
          (candidatePass !== passphrase &&
            (await verifyPassphrase(
              passphrase,
              currentSec.salt,
              currentSec.verifierHash,
            )));
        if (!ok) return false;
        const effectivePass = (await verifyPassphrase(
          candidatePass,
          currentSec.salt,
          currentSec.verifierHash,
        ))
          ? candidatePass
          : passphrase;
        const key = currentSec.encryptAtRest
          ? await deriveKeyFromPassphrase(effectivePass, currentSec.salt)
          : null;
        let restoredDb = current;
        if (typeof adapterPayload === 'string') {
          try {
            const parsedAdapter: unknown = JSON.parse(adapterPayload);
            if (isValidLaxDatabase(parsedAdapter)) {
              restoredDb = migrateDatabase(parsedAdapter);
            }
          } catch {
            // Fall back to in-memory/localStorage snapshot
          }
        }
        if (!currentSec.encryptAtRest && deps.adapter?.loadAttachments) {
          const idbAtts = await deps.adapter.loadAttachments();
          if (idbAtts.length > 0) {
            restoredDb = { ...restoredDb, attachments: idbAtts };
          }
        }
        deps.setMemoryState({ cachedDb: restoredDb, key, locked: false });
        if (!currentSec.verifierHash.startsWith('v2:')) {
          const upgraded = await hashPassphraseVerifier(
            effectivePass,
            currentSec.salt,
          );
          persistMeta({ salt: currentSec.salt, verifierHash: upgraded });
          deps.updateProfile({
            vaultSecurity: { ...currentSec, verifierHash: upgraded },
          });
        }
        return true;
      }

      let meta: { salt: string; verifierHash: string } | null = null;
      const storedSalt = deps.getStorage()?.getItem(saltKey);
      if (storedSalt) {
        try {
          meta = JSON.parse(storedSalt) as { salt: string; verifierHash: string };
        } catch {
          meta = null;
        }
      }
      if (!meta && deps.adapter?.loadVaultMeta) {
        meta = await deps.adapter.loadVaultMeta();
      }
      if (!meta || !rawCandidate) return false;

      try {
        const { salt, verifierHash } = meta;
        const matchedTrimmed = await verifyPassphrase(
          candidatePass,
          salt,
          verifierHash,
        );
        const matchedRaw =
          !matchedTrimmed &&
          candidatePass !== passphrase &&
          (await verifyPassphrase(passphrase, salt, verifierHash));
        if (!matchedTrimmed && !matchedRaw) return false;

        const effectivePass = matchedTrimmed ? candidatePass : passphrase;
        const key = await deriveKeyFromPassphrase(effectivePass, salt);
        const res = await parsePersistedDatabase(rawCandidate, key);
        if (res.rawJson) {
          const parsed = JSON.parse(res.rawJson);
          if (isValidLaxDatabase(parsed)) {
            const migrated = migrateDatabase(parsed);
            if (!verifierHash.startsWith('v2:')) {
              const upgraded = await hashPassphraseVerifier(effectivePass, salt);
              persistMeta({ salt, verifierHash: upgraded });
              if (migrated.profile.vaultSecurity) {
                migrated.profile.vaultSecurity = {
                  ...migrated.profile.vaultSecurity,
                  verifierHash: upgraded,
                };
              }
            }
            deps.setMemoryState({ cachedDb: migrated, key, locked: false });
            if (!verifierHash.startsWith('v2:') && deps.persistDatabase) {
              deps.persistDatabase(migrated);
            }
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
        persistMeta({ salt: sec.salt, verifierHash: sec.verifierHash });
        // Wipe decrypted DB and encryption key from RAM on lock
        deps.setMemoryState({ cachedDb: null, key: null, locked: true });
      }
    },

    async disable(): Promise<void> {
      const current = deps.readCurrent();
      persistMeta(null);
      if (
        current.profile.vaultSecurity?.encryptAtRest &&
        deps.adapter?.saveAttachment &&
        (current.attachments?.length ?? 0) > 0
      ) {
        const attsToRestore = [...(current.attachments ?? [])];
        const restoreOp = async () => {
          for (const att of attsToRestore) {
            await deps.adapter!.saveAttachment!(att);
          }
        };
        if (deps.enqueueOp) {
          await deps.enqueueOp(restoreOp);
        } else {
          await restoreOp();
        }
      }
      deps.setMemoryState({ cachedDb: current, key: null, locked: false });
      deps.updateProfile({ vaultSecurity: null });
    },
  };
}
