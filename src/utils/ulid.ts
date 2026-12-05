const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

let lastTimestamp = 0;
let lastRandom = new Uint8Array(10);

function fillRandom(bytes: Uint8Array): void {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
    return;
  }
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
}

export function generateUlid(nowMs = Date.now()): string {
  let time = nowMs;
  if (time <= lastTimestamp) {
    // Monotonic increment within the same millisecond
    let carry = 1;
    for (let i = 9; i >= 0 && carry > 0; i -= 1) {
      const sum = lastRandom[i] + carry;
      lastRandom[i] = sum & 0xff;
      carry = sum >> 8;
    }
    time = lastTimestamp;
  } else {
    lastTimestamp = time;
    lastRandom = new Uint8Array(10);
    fillRandom(lastRandom);
  }

  let timePart = '';
  let t = time;
  for (let i = 0; i < 10; i += 1) {
    timePart = CROCKFORD[t % 32] + timePart;
    t = Math.floor(t / 32);
  }

  // Encode 80 random bits (10 bytes) as 16 Crockford base32 characters
  let randPart = '';
  let bitBuffer = 0;
  let bitCount = 0;
  for (let i = 0; i < lastRandom.length; i += 1) {
    bitBuffer = (bitBuffer << 8) | lastRandom[i];
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      randPart += CROCKFORD[(bitBuffer >> bitCount) & 31];
    }
  }
  if (bitCount > 0) {
    randPart += CROCKFORD[(bitBuffer << (5 - bitCount)) & 31];
  }

  return `${timePart}${randPart.slice(0, 16)}`;
}
