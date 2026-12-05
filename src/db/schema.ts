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

const RETIRED_MODEL_MAP: Record<string, string> = {
  'gemini-4-hydrogen': 'gemini-2.5-flash',
  'gemini-4-argon': 'gemini-2.5-pro',
  'gemini-4-neon': 'gemini-2.5-flash',
  'gemini-4-carbon': 'gemini-2.5-pro',
  'gemini-3.8-flash': 'gemini-2.5-flash',
  'gemini-3.5-flash-lite': 'gemini-2.0-flash',
  'gemini-3.1-pro': 'gemini-2.5-pro',
  'claude-4.5-sonnet': 'claude-sonnet-4-5',
  'claude-4.5-opus': 'claude-sonnet-4-5',
  'claude-4.5-haiku': 'claude-3-5-haiku-latest',
  'grok-4.7': 'grok-3-mini',
  'grok-4.6': 'grok-3-mini',
  'grok-4.3': 'grok-3',
  'grok-4.20-reasoning': 'grok-3-mini',
  'grok-4.20-non-reasoning': 'grok-3-mini',
  'gpt-5.2': 'gpt-4.1',
  'gpt-5.1': 'gpt-4.1',
  'gpt-5': 'gpt-4.1',
  'gpt-5-mini': 'gpt-4.1-mini',
};

export function migrateDatabase(db: LaxDatabase): LaxDatabase {
  const deviceId = db.meta.deviceId || generateUlid();
  const migratedAi = db.profile?.aiProvider
    ? {
        ...db.profile.aiProvider,
        model:
          RETIRED_MODEL_MAP[db.profile.aiProvider.model] ??
          db.profile.aiProvider.model,
      }
    : db.profile?.aiProvider ?? null;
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
      aiProvider: migratedAi,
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
