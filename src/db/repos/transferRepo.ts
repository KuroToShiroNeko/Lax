import { parseMarkdownWithFrontmatter } from '../../markdown/frontmatter';
import {
  exportWorkspaceToZip,
  importWorkspaceFromZip,
} from '../../markdown/zipWorkspace';
import { mergeDatabases } from '../../storage/syncMerge';
import type { LaxDatabase } from '../../types/lax';
import { extractPdfTextFromBuffer } from '../../utils/attachments';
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
    const written = merge
      ? rt.write(mergeDatabases(rt.read(), incoming))
      : rt.write(incoming);
    if (
      rt.adapter?.saveAttachment &&
      !written.profile.vaultSecurity?.encryptAtRest
    ) {
      const attsToSync = [...(written.attachments ?? [])];
      void rt.writeQueue.enqueue(async () => {
        if (!merge && rt.adapter?.clearAttachments) {
          await rt.adapter.clearAttachments();
        }
        for (const att of attsToSync) {
          await rt.adapter!.saveAttachment!(att);
        }
      });
    }
    return written;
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
        let extractedText = att.name;
        const commaIdx = att.dataBase64.indexOf(',');
        const rawB64 = commaIdx >= 0 ? att.dataBase64.slice(commaIdx + 1) : att.dataBase64;
        if (
          att.mimeType === 'application/pdf' ||
          /\.pdf$/i.test(att.name)
        ) {
          try {
            const bin = atob(rawB64);
            const buf = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i);
            const pdfText = extractPdfTextFromBuffer(buf.buffer);
            if (pdfText) extractedText = `${att.name}\n${pdfText}`;
          } catch {
            // keep filename fallback
          }
        } else if (
          att.mimeType.startsWith('text/') ||
          /\.(md|txt|json|csv|ts|tsx|js|py)$/i.test(att.name)
        ) {
          try {
            const bin = atob(rawB64);
            const buf = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i);
            const decoded = new TextDecoder().decode(buf).slice(0, 12000);
            if (decoded) extractedText = `${att.name}\n${decoded}`;
          } catch {
            // keep filename fallback
          }
        }
        attachmentsRepo.add({ ...att, extractedText });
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
