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

/**
 * Merges versioned records using deterministic LWW + revision comparison while
 * preserving equal-revision soft-delete tombstones so deletions propagate safely.
 */
function mergeVersionedEntities<T extends VersionedEntity>(
  localItems: T[],
  incomingItems: T[],
  onEqualRevisionTie?: (localItem: T, incomingItem: T) => T,
  onIncomingWins?: (localItem: T, incomingItem: T) => T,
): T[] {
  const map = new Map<string, T>();
  for (const item of localItems) {
    map.set(item.id, item);
  }
  for (const inc of incomingItems) {
    const existing = map.get(inc.id);
    if (!existing) {
      map.set(inc.id, inc);
      continue;
    }
    const cmp = compareVersions(existing, inc);
    if (cmp < 0) {
      map.set(inc.id, onIncomingWins ? onIncomingWins(existing, inc) : inc);
    } else if (cmp === 0) {
      const resolved = onEqualRevisionTie
        ? onEqualRevisionTie(existing, inc)
        : existing;
      map.set(inc.id, {
        ...resolved,
        deletedAt: existing.deletedAt || inc.deletedAt || null,
      });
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

export function mergeDatabases(
  localRaw: LaxDatabase,
  incomingRaw: LaxDatabase,
): LaxDatabase {
  const local = migrateDatabase(localRaw);
  const incoming = migrateDatabase(incomingRaw);

  const folders = mergeVersionedEntities<FolderRecord>(
    local.folders,
    incoming.folders,
  );
  const notes = mergeVersionedEntities<NoteRecord>(
    local.notes,
    incoming.notes,
    (existing, inc) => ({
      ...existing,
      properties: { ...(inc.properties ?? {}), ...(existing.properties ?? {}) },
    }),
    (existing, inc) => ({
      ...inc,
      properties: { ...(existing.properties ?? {}), ...(inc.properties ?? {}) },
    }),
  );

  const revisions = mergeById<NoteRevisionRecord>(
    local.revisions ?? [],
    incoming.revisions ?? [],
  )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 300);

  return {
    ...local,
    meta: {
      ...local.meta,
      updatedAt:
        local.meta.updatedAt > incoming.meta.updatedAt
          ? local.meta.updatedAt
          : incoming.meta.updatedAt,
    },
    folders,
    notes,
    revisions,
    attachments: mergeById<AttachmentRecord>(
      local.attachments ?? [],
      incoming.attachments ?? [],
    ),
    podcasts: mergeById(local.podcasts, incoming.podcasts),
    chatSessions: mergeById(local.chatSessions, incoming.chatSessions),
    notifications: mergeById(local.notifications, incoming.notifications).slice(
      0,
      50,
    ),
  };
}
