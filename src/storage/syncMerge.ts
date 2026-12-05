import type {
  AttachmentRecord,
  FolderRecord,
  LaxDatabase,
  NoteRecord,
  NoteRevisionRecord,
} from '../types/lax';
import { migrateDatabase } from '../db/schema';

interface VersionedEntity {
  id: string;
  revision?: number;
  deviceId?: string;
  updatedAt: string;
  deletedAt?: string | null;
}

function compareVersions(a: VersionedEntity, b: VersionedEntity): number {
  const revA = a.revision ?? 1;
  const revB = b.revision ?? 1;
  if (revA !== revB) return revA - revB;
  if (a.updatedAt !== b.updatedAt) {
    return a.updatedAt.localeCompare(b.updatedAt);
  }
  return (a.deviceId ?? '').localeCompare(b.deviceId ?? '');
}

function mergeNotes(localNotes: NoteRecord[], incomingNotes: NoteRecord[]): NoteRecord[] {
  const map = new Map<string, NoteRecord>();
  for (const n of localNotes) {
    map.set(n.id, n);
  }
  for (const inc of incomingNotes) {
    const existing = map.get(inc.id);
    if (!existing) {
      map.set(inc.id, inc);
      continue;
    }
    const cmp = compareVersions(existing, inc);
    if (cmp < 0) {
      map.set(inc.id, {
        ...inc,
        properties: { ...(existing.properties ?? {}), ...(inc.properties ?? {}) },
      });
    } else if (cmp === 0) {
      map.set(inc.id, {
        ...existing,
        properties: { ...(inc.properties ?? {}), ...(existing.properties ?? {}) },
        deletedAt: existing.deletedAt || inc.deletedAt || null,
      });
    }
  }
  return Array.from(map.values());
}

function mergeFolders(
  localFolders: FolderRecord[],
  incomingFolders: FolderRecord[],
): FolderRecord[] {
  const map = new Map<string, FolderRecord>();
  for (const f of localFolders) map.set(f.id, f);
  for (const inc of incomingFolders) {
    const existing = map.get(inc.id);
    if (!existing || compareVersions(existing, inc) < 0) {
      map.set(inc.id, inc);
    }
  }
  return Array.from(map.values());
}

function mergeById<T extends { id: string }>(a: T[], b: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of a) map.set(item.id, item);
  for (const item of b) {
    if (!map.has(item.id)) map.set(item.id, item);
  }
  return Array.from(map.values());
}

export function mergeDatabases(localRaw: LaxDatabase, incomingRaw: LaxDatabase): LaxDatabase {
  const local = migrateDatabase(localRaw);
  const incoming = migrateDatabase(incomingRaw);

  return {
    ...local,
    meta: {
      ...local.meta,
      updatedAt:
        local.meta.updatedAt > incoming.meta.updatedAt
          ? local.meta.updatedAt
          : incoming.meta.updatedAt,
    },
    folders: mergeFolders(local.folders, incoming.folders),
    notes: mergeNotes(local.notes, incoming.notes),
    revisions: mergeById<NoteRevisionRecord>(
      local.revisions ?? [],
      incoming.revisions ?? [],
    ),
    attachments: mergeById<AttachmentRecord>(
      local.attachments ?? [],
      incoming.attachments ?? [],
    ),
    podcasts: mergeById(local.podcasts, incoming.podcasts),
    chatSessions: mergeById(local.chatSessions, incoming.chatSessions),
    notifications: mergeById(local.notifications, incoming.notifications).slice(0, 50),
  };
}
