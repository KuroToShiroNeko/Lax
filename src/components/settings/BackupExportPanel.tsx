import React, { useRef, useState } from 'react';
import { Archive, Download, FileUp, RotateCcw, Upload } from 'lucide-react';
import { downloadBlob, downloadUint8Array } from '../../utils/download';
import { getLocalIsoDate } from '../../utils/time';

interface BackupExportPanelProps {
  notesCount: number;
  foldersCount: number;
  attachmentsCount: number;
  exportJson: (options?: { includeSecrets?: boolean }) => string;
  importJson: (jsonText: string, merge?: boolean) => void;
  exportZipBytes: () => Uint8Array;
  importZipBytes: (bytes: Uint8Array) => { importedNotes: number };
  importMarkdownFiles: (
    files: Array<{ name: string; content: string }>,
  ) => { importedNotes: number };
  onReset: () => void;
  onStatus: (message: string) => void;
  onError: (message: string) => void;
}

export function BackupExportPanel({
  notesCount,
  foldersCount,
  attachmentsCount,
  exportJson,
  importJson,
  exportZipBytes,
  importZipBytes,
  importMarkdownFiles,
  onReset,
  onStatus,
  onError,
}: BackupExportPanelProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [includeSecrets, setIncludeSecrets] = useState(false);

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const mergeInputRef = useRef<HTMLInputElement | null>(null);
  const zipImportInputRef = useRef<HTMLInputElement | null>(null);
  const mdImportInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportZip = () => {
    downloadUint8Array(
      exportZipBytes(),
      `lax-markdown-workspace-${getLocalIsoDate()}.zip`,
    );
    onStatus('Exported Markdown + YAML workspace (.zip).');
  };

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = importZipBytes(buf);
      onStatus(`Imported ${res.importedNotes} Markdown note(s) from ZIP.`);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Failed to import ZIP archive.',
      );
    }
  };

  const handleImportMarkdownFiles = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    try {
      const loaded = await Promise.all(
        files.map(async (f) => ({ name: f.name, content: await f.text() })),
      );
      const res = importMarkdownFiles(loaded);
      onStatus(`Imported ${res.importedNotes} .md file(s).`);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Failed to import Markdown files.',
      );
    }
  };

  const handleExportJson = () => {
    const json = exportJson({ includeSecrets });
    downloadBlob(
      new Blob([json], { type: 'application/json' }),
      `lax-backup-${getLocalIsoDate()}.json`,
    );
    onStatus(
      includeSecrets
        ? 'Exported local database JSON backup (with API keys).'
        : 'Exported local database JSON backup (API keys redacted).',
    );
  };

  const handleImportJson = (
    e: React.ChangeEvent<HTMLInputElement>,
    merge: boolean,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (typeof reader.result === 'string') {
          importJson(reader.result, merge);
          onStatus(
            merge
              ? 'Merged incoming backup using conflict-free revisions.'
              : 'Imported backup successfully.',
          );
        }
      } catch (err) {
        onError(
          err instanceof Error ? err.message : 'Failed to import backup.',
        );
      }
    };
    reader.readAsText(file);
  };

  const handleResetClick = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    onReset();
  };

  return (
    <section className="space-y-3 pt-2 border-t border-white/5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
        Portable Markdown & Local Database
      </h3>
      <div className="glass-pill rounded-2xl p-4 text-xs text-zinc-400 flex justify-between">
        <span>Notes: {notesCount}</span>
        <span>Folders: {foldersCount}</span>
        <span>Files: {attachmentsCount}</span>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={handleExportZip}
          className="flex items-center justify-center gap-2 py-3 nav-pill-purple rounded-2xl text-xs font-semibold text-white"
        >
          <Archive className="w-4 h-4" />
          Export .ZIP (.md)
        </button>
        <button
          type="button"
          onClick={() => zipImportInputRef.current?.click()}
          className="flex items-center justify-center gap-2 py-3 glass-pill rounded-2xl text-xs font-medium text-white"
        >
          <FileUp className="w-4 h-4" />
          Import .ZIP
        </button>
        <input
          ref={zipImportInputRef}
          type="file"
          accept=".zip,application/zip"
          onChange={(e) => void handleImportZip(e)}
          className="sr-only"
        />
      </div>

      <button
        type="button"
        onClick={() => mdImportInputRef.current?.click()}
        className="w-full flex items-center justify-center gap-2 py-2.5 glass-pill rounded-2xl text-xs font-medium text-white"
      >
        <Upload className="w-4 h-4" />
        Import Markdown (.md) Files
      </button>
      <input
        ref={mdImportInputRef}
        type="file"
        multiple
        accept=".md,text/markdown,text/plain"
        onChange={(e) => void handleImportMarkdownFiles(e)}
        className="sr-only"
      />

      <label className="flex items-center gap-2 text-[11px] text-zinc-400 px-1">
        <input
          type="checkbox"
          checked={includeSecrets}
          onChange={(e) => setIncludeSecrets(e.target.checked)}
        />
        Include AI API keys in JSON export
      </label>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={handleExportJson}
          className="flex items-center justify-center gap-1.5 py-2.5 glass-pill rounded-2xl text-[11px] font-medium text-white"
        >
          <Download className="w-3.5 h-3.5" />
          JSON
        </button>
        <button
          type="button"
          onClick={() => backupInputRef.current?.click()}
          className="flex items-center justify-center gap-1.5 py-2.5 glass-pill rounded-2xl text-[11px] font-medium text-white"
        >
          <Upload className="w-3.5 h-3.5" />
          Restore
        </button>
        <button
          type="button"
          onClick={() => mergeInputRef.current?.click()}
          className="flex items-center justify-center gap-1.5 py-2.5 glass-pill rounded-2xl text-[11px] font-medium text-white"
        >
          Merge Sync
        </button>
        <input
          ref={backupInputRef}
          type="file"
          accept="application/json"
          onChange={(e) => handleImportJson(e, false)}
          className="sr-only"
        />
        <input
          ref={mergeInputRef}
          type="file"
          accept="application/json"
          onChange={(e) => handleImportJson(e, true)}
          className="sr-only"
        />
      </div>

      <button
        type="button"
        onClick={handleResetClick}
        className={`w-full flex items-center justify-center gap-2 py-3 rounded-2xl text-xs font-medium border transition-colors ${
          confirmReset
            ? 'bg-red-500/20 border-red-500/40 text-red-200'
            : 'glass-pill text-zinc-400 hover:text-red-300'
        }`}
      >
        <RotateCcw className="w-4 h-4" />
        {confirmReset
          ? 'Tap again to erase all local data'
          : 'Reset Local Database'}
      </button>
    </section>
  );
}
