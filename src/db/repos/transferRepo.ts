import { parseMarkdownWithFrontmatter } from '../../markdown/frontmatter';
import {
  exportWorkspaceToZip,
  importWorkspaceFromZip,
} from '../../markdown/zipWorkspace';
import { mergeDatabases } from '../../storage/syncMerge';
import type { LaxDatabase } from '../../types/lax';
import { isValidLaxDatabase, migrateDatabase } from '../schema';
import type { createFoldersRepo, createNotesRepo } from './notesRepo';
import type { createAttachmentsRepo } from './collectionsRepo';
import type { RepoRuntime } from './types';

export function createTransferHandlers(
  rt: RepoRuntime,
  foldersRepo: ReturnType<typeof createFoldersRepo>,
  notesRepo: ReturnType<typeof createNotesRepo>['notesRepo'],
  attachmentsRepo: ReturnType<typeof createAttachmentsRepo>,
) {
  const exportJson = (options: { includeSecrets?: boolean } = {}): string => {
    const snapshot = rt.read();
    if (options.includeSecrets || !snapshot.profile.aiProvider) {
      return JSON.stringify(snapshot, null, 2);
    }
    const sanitized: LaxDatabase = {
      ...snapshot,
      profile: {
        ...snapshot.profile,
        aiProvider: {
          ...snapshot.profile.aiProvider,
          apiKey: '',
        },
      },
    };
    return JSON.stringify(sanitized, null, 2);
  };

  const importJson = (jsonString: string, merge = false): LaxDatabase => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonString);
    } catch {
      throw new Error('Invalid JSON backup file.');
    }
    if (!isValidLaxDatabase(parsed)) {
      throw new Error('Backup JSON does not match Lax database schema.');
    }
    const incoming = migrateDatabase(parsed);
    if (merge) {
      return rt.write(mergeDatabases(rt.read(), incoming));
    }
    return rt.write(incoming);
  };

  const exportZipBytes = (): Uint8Array => exportWorkspaceToZip(rt.read());

  const importZipBytes = (zipBytes: Uint8Array): { importedNotes: number } => {
    const parsed = importWorkspaceFromZip(zipBytes);
    const folderIdByName = new Map<string, string>();
    for (const f of foldersRepo.list()) {
      folderIdByName.set(f.name.toLowerCase(), f.id);
    }
    for (const folderInput of parsed.folders) {
      if (!folderIdByName.has(folderInput.name.toLowerCase())) {
        const created = foldersRepo.create({ name: folderInput.name });
        folderIdByName.set(created.name.toLowerCase(), created.id);
      }
    }
    for (const att of parsed.attachments) {
      if (!attachmentsRepo.getById(att.id)) {
        attachmentsRepo.add(att);
      }
    }
    let count = 0;
    const activeNotes = notesRepo.list();
    for (const noteInput of parsed.notes) {
      const folderId = noteInput.folderName
        ? folderIdByName.get(noteInput.folderName.toLowerCase()) ?? null
        : null;
      const existingById = noteInput.id
        ? notesRepo.getById(noteInput.id)
        : null;
      const existingDaily =
        !existingById && noteInput.dailyDate
          ? activeNotes.find(
              (n) => n.isDaily && n.dailyDate === noteInput.dailyDate,
            ) ?? null
          : null;
      const target = existingById ?? existingDaily;
      if (target) {
        notesRepo.update(target.id, {
          title: noteInput.title,
          content: noteInput.content,
          category: noteInput.category,
          folderId: folderId ?? target.folderId,
          pinned: noteInput.pinned,
          properties: noteInput.properties,
          propertyTypes: noteInput.propertyTypes,
        });
      } else {
        notesRepo.create({
          id: noteInput.id,
          title: noteInput.title,
          content: noteInput.content,
          category: noteInput.category,
          folderId,
          pinned: noteInput.pinned,
          isDaily: Boolean(noteInput.dailyDate),
          dailyDate: noteInput.dailyDate,
          properties: noteInput.properties,
          propertyTypes: noteInput.propertyTypes,
        });
      }
      count += 1;
    }
    return { importedNotes: count };
  };

  const importMarkdownFiles = (
    files: Array<{ name: string; content: string }>,
  ): { importedNotes: number } => {
    const folderIdByName = new Map<string, string>();
    for (const f of foldersRepo.list()) {
      folderIdByName.set(f.name.toLowerCase(), f.id);
    }
    let count = 0;
    for (const file of files) {
      const fallbackTitle = file.name.replace(/\.md$/i, '');
      const parsed = parseMarkdownWithFrontmatter(file.content, fallbackTitle);
      let folderId: string | null = null;
      if (parsed.folderName) {
        const key = parsed.folderName.toLowerCase();
        folderId =
          folderIdByName.get(key) ??
          (() => {
            const f = foldersRepo.create({ name: parsed.folderName! });
            folderIdByName.set(key, f.id);
            return f.id;
          })();
      }
      notesRepo.create({
        title: parsed.title,
        content: parsed.content,
        category: parsed.category,
        folderId,
        pinned: parsed.pinned,
        isDaily: Boolean(parsed.dailyDate),
        dailyDate: parsed.dailyDate,
        properties: parsed.properties,
        propertyTypes: parsed.propertyTypes,
      });
      count += 1;
    }
    return { importedNotes: count };
  };

  return {
    exportJson,
    importJson,
    exportZipBytes,
    importZipBytes,
    importMarkdownFiles,
  };
}
