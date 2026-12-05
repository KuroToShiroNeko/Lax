/**
 * Shared client-side download helpers for JSON and ZIP vault backups.
 */

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadUint8Array(
  bytes: Uint8Array,
  filename: string,
  mimeType = 'application/zip',
): void {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  downloadBlob(new Blob([buffer], { type: mimeType }), filename);
}
