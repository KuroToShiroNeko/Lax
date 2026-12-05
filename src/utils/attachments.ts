import { inflateSync, unzlibSync } from 'fflate';
import type { AiProviderConfig, AttachmentRecord } from '../types/lax';
import { askLaxAi, isAiConfigured } from '../services/aiService';

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB per file to protect WebView memory

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function unescapePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, ' ')
    .replace(/\\t/g, ' ')
    .replace(/\\([()\\])/g, '$1')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function extractTextOperators(streamText: string, chunks: string[]): void {
  // Single literal string operators: (text) Tj or (text) '
  const tjRegex = /\(([^()]*(?:\\.[^()]*)*)\)\s*(?:Tj|')/g;
  let match: RegExpExecArray | null;
  while ((match = tjRegex.exec(streamText)) !== null && chunks.length < 600) {
    const cleaned = unescapePdfLiteral(match[1]).trim();
    if (cleaned.length >= 2) chunks.push(cleaned);
  }

  // Kerning text array operators: [(Hello ) -20 (World)] TJ
  const arrayRegex = /\[([^\]]+)\]\s*TJ/g;
  while ((match = arrayRegex.exec(streamText)) !== null && chunks.length < 600) {
    const inner = match[1];
    const partRegex = /\(([^()]*(?:\\.[^()]*)*)\)/g;
    let partMatch: RegExpExecArray | null;
    const parts: string[] = [];
    while ((partMatch = partRegex.exec(inner)) !== null) {
      const piece = unescapePdfLiteral(partMatch[1]);
      if (piece) parts.push(piece);
    }
    const joined = parts.join('').trim();
    if (joined.length >= 2) chunks.push(joined);
  }
}

export function extractPdfTextFromBuffer(buffer: ArrayBuffer): string {
  try {
    const bytes = new Uint8Array(buffer);
    const latin = new TextDecoder('latin1').decode(bytes);
    const chunks: string[] = [];

    // 1. Decompress FlateDecode PDF streams (handles modern compressed PDFs offline via fflate)
    const streamRegex = /stream\r?\n/g;
    let streamMatch: RegExpExecArray | null;
    let scannedStreams = 0;
    while (
      (streamMatch = streamRegex.exec(latin)) !== null &&
      chunks.length < 600 &&
      scannedStreams < 120
    ) {
      scannedStreams += 1;
      const streamStart = streamMatch.index + streamMatch[0].length;
      const endIdx = latin.indexOf('endstream', streamStart);
      if (endIdx === -1) break;

      let streamEnd = endIdx;
      while (
        streamEnd > streamStart &&
        (bytes[streamEnd - 1] === 10 || bytes[streamEnd - 1] === 13)
      ) {
        streamEnd -= 1;
      }

      const headerWindow = latin.slice(
        Math.max(0, streamMatch.index - 280),
        streamMatch.index,
      );
      const slice = bytes.subarray(streamStart, streamEnd);
      if (/\/FlateDecode\b/.test(headerWindow)) {
        try {
          const decompressed = unzlibSync(slice);
          extractTextOperators(
            new TextDecoder('latin1').decode(decompressed),
            chunks,
          );
          continue;
        } catch {
          try {
            const decompressed = inflateSync(slice);
            extractTextOperators(
              new TextDecoder('latin1').decode(decompressed),
              chunks,
            );
            continue;
          } catch {
            // Fall through to raw scan on malformed compressed streams
          }
        }
      }
      extractTextOperators(latin.slice(streamStart, streamEnd), chunks);
    }

    // 2. Fallback scan outside explicit stream markers for simple ASCII PDFs
    if (chunks.length === 0) {
      extractTextOperators(latin, chunks);
    }

    return chunks.join(' ').replace(/\s+/g, ' ').trim().slice(0, 8000);
  } catch {
    return '';
  }
}

export async function ingestAttachmentFile(file: File): Promise<{
  name: string;
  mimeType: string;
  size: number;
  dataBase64: string;
  extractedText: string;
}> {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(
      `"${file.name}" exceeds the 15 MB per-attachment limit.`,
    );
  }
  const mimeType = file.type || 'application/octet-stream';
  const dataBase64 = await readAsDataUrl(file);
  let extractedText = file.name;

  if (
    mimeType.startsWith('text/') ||
    /\.(md|txt|json|csv|ts|tsx|js|py)$/i.test(file.name)
  ) {
    try {
      const text = await file.text();
      extractedText = `${file.name}\n${text.slice(0, 12000)}`;
    } catch {
      extractedText = file.name;
    }
  } else if (mimeType === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    try {
      const buf = await file.arrayBuffer();
      const pdfText = extractPdfTextFromBuffer(buf);
      extractedText = pdfText ? `${file.name}\n${pdfText}` : file.name;
    } catch {
      extractedText = file.name;
    }
  }

  return {
    name: file.name,
    mimeType,
    size: file.size,
    dataBase64,
    extractedText,
  };
}

export async function extractAttachmentTextWithAi(
  attachment: AttachmentRecord,
  config: AiProviderConfig | null | undefined,
): Promise<string> {
  if (!isAiConfigured(config)) {
    throw new Error('Configure an AI provider in Settings to run AI OCR/indexing.');
  }
  const isImage =
    attachment.mimeType.startsWith('image/') &&
    attachment.dataBase64.startsWith('data:image/');
  const prompt = isImage
    ? `Transcribe all visible text (OCR) and list key searchable concepts or entities visible in the attached image "${attachment.name}". Return clean plain text.`
    : `Extract searchable keywords, title, and concise text summary for attachment "${attachment.name}" (${attachment.mimeType}, ${attachment.size} bytes). Current extracted text: "${attachment.extractedText.slice(0, 1000)}".`;

  const summary = await askLaxAi({
    prompt,
    notes: [],
    config,
    imageAttachment: isImage
      ? {
          mimeType: attachment.mimeType,
          dataBase64: attachment.dataBase64,
        }
      : undefined,
  });
  return `${attachment.name}\n${summary}`.slice(0, 12000);
}
