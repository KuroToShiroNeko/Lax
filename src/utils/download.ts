import { isNativeAndroid, shareNativeFile } from '../native/laxNativeBridge';

function bytesToPureBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    parts.push(
      String.fromCharCode(
        ...bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length)),
      ),
    );
  }
  return btoa(parts.join(''));
}

async function blobToPureBase64(blob: Blob): Promise<string> {
  if (typeof blob.arrayBuffer === 'function') {
    const ab = await blob.arrayBuffer();
    return bytesToPureBase64(new Uint8Array(ab));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to encode export file.'));
    reader.readAsDataURL(blob);
  });
}

function triggerWebBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body?.appendChild(link);
  link.click();
  document.body?.removeChild(link);
  // Delay revocation slightly so Chromium/WebKit doesn't abort large downloads
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Shared client-side export helper using Android native FileProvider Share on
 * Capacitor and standard Blob anchor downloads on desktop/mobile web.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  if (isNativeAndroid()) {
    void blobToPureBase64(blob)
      .then((dataBase64) =>
        shareNativeFile({
          filename,
          dataBase64,
          mimeType: blob.type || 'application/octet-stream',
        }),
      )
      .catch(() => {
        triggerWebBlobDownload(blob, filename);
      });
    return;
  }
  triggerWebBlobDownload(blob, filename);
}

export function downloadUint8Array(
  bytes: Uint8Array,
  filename: string,
  mimeType = 'application/zip',
): void {
  if (isNativeAndroid()) {
    const dataBase64 = bytesToPureBase64(bytes);
    void shareNativeFile({ filename, dataBase64, mimeType }).catch(() => {
      const buffer = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(buffer).set(bytes);
      triggerWebBlobDownload(new Blob([buffer], { type: mimeType }), filename);
    });
    return;
  }
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  triggerWebBlobDownload(new Blob([buffer], { type: mimeType }), filename);
}
