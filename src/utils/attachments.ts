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

function extractPdfAsciiText(buffer: ArrayBuffer): string {
  try {
    const raw = new TextDecoder('latin1').decode(new Uint8Array(buffer));
    // Extract parenthesized literal strings inside PDF content streams (Tj / TJ)
    const chunks: string[] = [];
    const regex = /\(([^()\\]{3,120})\)\s*(?:Tj|TJ|')/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(raw)) !== null && chunks.length < 400) {
      const cleaned = match[1].replace(/[^\x20-\x7E]/g, ' ').trim();
      if (cleaned.length >= 2) chunks.push(cleaned);
    }
    return chunks.join(' ').slice(0, 8000);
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
      const pdfText = extractPdfAsciiText(buf);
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
  const summary = await askLaxAi({
    prompt: `Extract searchable keywords, title, and concise text summary for attachment "${attachment.name}" (${attachment.mimeType}, ${attachment.size} bytes). Current extracted text: "${attachment.extractedText.slice(0, 1000)}".`,
    notes: [],
    config,
  });
  return `${attachment.name}\n${summary}`.slice(0, 12000);
}
