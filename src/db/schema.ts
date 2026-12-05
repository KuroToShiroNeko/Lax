import type { LaxDatabase } from '../types/lax';
import { generateUlid } from '../utils/ulid';

export const LAX_DB_STORAGE_KEY = 'lax.db.v1';
export const LAX_SCHEMA_VERSION = 2 as const;

export function createEmptyDatabase(
  nowIso = new Date().toISOString(),
  deviceId = generateUlid(),
): LaxDatabase {
  return {
    meta: {
      schemaVersion: LAX_SCHEMA_VERSION,
      deviceId,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    profile: {
      displayName: '',
      avatarDataUrl: null,
      aiProvider: null,
      theme: 'dark',
      fontSize: 'md',
      fontFamily: 'sans',
      readingMeasure: 'comfortable',
      startupAnimation: true,
      vaultSecurity: null,
    },
    folders: [],
    notes: [],
    revisions: [],
    attachments: [],
    podcasts: [],
    chatSessions: [],
    notifications: [],
  };
}

export function isValidLaxDatabase(value: unknown): value is LaxDatabase {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<LaxDatabase>;
  const version = candidate.meta?.schemaVersion;
  return (
    Boolean(candidate.meta) &&
    (version === 1 || version === 2) &&
    Boolean(candidate.profile) &&
    typeof candidate.profile?.displayName === 'string' &&
    Array.isArray(candidate.folders) &&
    Array.isArray(candidate.notes) &&
    Array.isArray(candidate.podcasts) &&
    Array.isArray(candidate.chatSessions) &&
    Array.isArray(candidate.notifications)
  );
}

export function migrateDatabase(db: LaxDatabase): LaxDatabase {
  const deviceId = db.meta.deviceId || generateUlid();
  return {
    ...db,
    meta: {
      ...db.meta,
      schemaVersion: LAX_SCHEMA_VERSION,
      deviceId,
    },
    profile: {
      theme: 'dark',
      fontSize: 'md',
      fontFamily: 'sans',
      readingMeasure: 'comfortable',
      startupAnimation: true,
      vaultSecurity: null,
      ...db.profile,
    },
    folders: db.folders.map((f) => ({
      ...f,
      revision: f.revision ?? 1,
      deviceId: f.deviceId ?? deviceId,
      deletedAt: f.deletedAt ?? null,
    })),
    notes: db.notes.map((n) => ({
      ...n,
      properties: n.properties ?? {},
      propertyTypes: n.propertyTypes ?? {},
      attachmentIds: n.attachmentIds ?? [],
      revision: n.revision ?? 1,
      deviceId: n.deviceId ?? deviceId,
      deletedAt: n.deletedAt ?? null,
    })),
    revisions: db.revisions ?? [],
    attachments: db.attachments ?? [],
  };
}
