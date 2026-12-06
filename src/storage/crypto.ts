const PBKDF2_ITERATIONS = 100_000;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function generateSaltBase64(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64(bytes);
}

export async function deriveKeyFromPassphrase(
  passphrase: string,
  saltBase64: string,
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(fromBase64(saltBase64)),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0;
    const codeB = i < b.length ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

export async function hashPassphraseVerifier(
  passphrase: string,
  saltBase64: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(fromBase64(saltBase64)),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return `v2:${toBase64(new Uint8Array(bits))}`;
}

export async function verifyPassphrase(
  passphrase: string,
  saltBase64: string,
  expectedHash: string,
): Promise<boolean> {
  if (expectedHash.startsWith('v2:')) {
    const actual = await hashPassphraseVerifier(passphrase, saltBase64);
    return constantTimeEqual(actual, expectedHash);
  }
  // Legacy lax-vault-v1 single-pass SHA-256 fallback for existing vaults
  const encoder = new TextEncoder();
  const payload = encoder.encode(`lax-vault-v1:${saltBase64}:${passphrase}`);
  const digest = await crypto.subtle.digest('SHA-256', payload);
  const legacyActual = toBase64(new Uint8Array(digest));
  return constantTimeEqual(legacyActual, expectedHash);
}

export interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  iv: string;
  ciphertext: string;
}

export async function encryptPayload(
  plaintext: string,
  key: CryptoKey,
): Promise<EncryptedEnvelope> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoder = new TextEncoder();
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    encoder.encode(plaintext),
  );
  return {
    v: 1,
    alg: 'AES-256-GCM',
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptPayload(
  envelope: EncryptedEnvelope,
  key: CryptoKey,
): Promise<string> {
  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext),
  );
  return new TextDecoder().decode(decrypted);
}

export interface EncryptedIdbSentinel {
  v: 1;
  alg: 'AES-256-GCM';
  idbOnly: true;
}

export function createEncryptedIdbSentinel(): string {
  const sentinel: EncryptedIdbSentinel = {
    v: 1,
    alg: 'AES-256-GCM',
    idbOnly: true,
  };
  return JSON.stringify(sentinel);
}

export function isEncryptedIdbSentinel(
  value: unknown,
): value is EncryptedIdbSentinel {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<EncryptedIdbSentinel>;
  return (
    candidate.v === 1 &&
    candidate.alg === 'AES-256-GCM' &&
    candidate.idbOnly === true
  );
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<EncryptedEnvelope>;
  return (
    candidate.v === 1 &&
    candidate.alg === 'AES-256-GCM' &&
    typeof candidate.iv === 'string' &&
    typeof candidate.ciphertext === 'string'
  );
}
