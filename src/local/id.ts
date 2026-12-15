const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

/**
 * Generates a Firestore-compatible 20-character alphanumeric document ID on the client
 * so newly created items have their final deterministic ID before any network call.
 */
export function generateClientId(length = 20): string {
  const bytes = randomBytes(length);
  let id = '';
  for (let i = 0; i < length; i++) {
    id += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return id;
}

let opCounter = 0;

/**
 * Generates a unique, roughly time-ordered operation ID for outbox entries.
 */
export function generateOpId(): string {
  opCounter = (opCounter + 1) % 10000;
  const suffix = generateClientId(8);
  return `op_${Date.now()}_${opCounter}_${suffix}`;
}
