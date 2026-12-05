import type { LaxDatabase } from '../types/lax';

export const LAX_DB_STORAGE_KEY = 'lax.db.v1';
export const LAX_SCHEMA_VERSION = 1 as const;

export function createEmptyDatabase(nowIso = new Date().toISOString()): LaxDatabase {
  return {
    meta: {
      schemaVersion: LAX_SCHEMA_VERSION,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    profile: {
      displayName: '',
      avatarDataUrl: null,
      aiProvider: null,
    },
    folders: [],
    notes: [],
    podcasts: [],
    chatSessions: [],
    notifications: [],
  };
}

export function isValidLaxDatabase(value: unknown): value is LaxDatabase {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<LaxDatabase>;
  return (
    Boolean(candidate.meta) &&
    candidate.meta?.schemaVersion === LAX_SCHEMA_VERSION &&
    Boolean(candidate.profile) &&
    typeof candidate.profile?.displayName === 'string' &&
    Array.isArray(candidate.folders) &&
    Array.isArray(candidate.notes) &&
    Array.isArray(candidate.podcasts) &&
    Array.isArray(candidate.chatSessions) &&
    Array.isArray(candidate.notifications)
  );
}
