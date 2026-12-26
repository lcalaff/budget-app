// Passcode-based encryption: PBKDF2-SHA256 → AES-256-GCM, all from the browser's built-in WebCrypto.

export const KDF_ITERATIONS = 600_000;
export const MIN_PASSCODE = 6;

export interface PasscodeKey {
  key: CryptoKey;
  salt: Uint8Array<ArrayBuffer>;
  iterations: number;
}

export interface Sealed {
  salt: Uint8Array<ArrayBuffer>;
  iterations: number;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

export class WrongPasscodeError extends Error {
  constructor() {
    super('Wrong passcode.');
  }
}

export async function deriveKey(
  passcode: string,
  salt: Uint8Array<ArrayBuffer> = crypto.getRandomValues(new Uint8Array(16)),
  iterations = KDF_ITERATIONS,
): Promise<PasscodeKey> {
  const raw = new TextEncoder().encode(passcode.normalize('NFKC'));
  const base = await crypto.subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  return { key, salt, iterations };
}

export async function seal(k: PasscodeKey, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // must be fresh for every message
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k.key, new TextEncoder().encode(JSON.stringify(value)));
  return { salt: k.salt, iterations: k.iterations, iv, data };
}

/** Throws WrongPasscodeError if the key doesn't match or the data was altered. */
export async function unseal(k: PasscodeKey, s: Pick<Sealed, 'iv' | 'data'>): Promise<unknown> {
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv }, k.key, s.data);
  } catch {
    throw new WrongPasscodeError();
  }
  return JSON.parse(new TextDecoder().decode(plain));
}

export function toBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Plain-language warning when a passcode is too easy to guess from a copied file. */
export function passcodeAdvice(p: string): string {
  if (p.length < MIN_PASSCODE) return `At least ${MIN_PASSCODE} characters.`;
  if (/^\d+$/.test(p) && p.length < 12)
    return 'Fine against someone picking up your phone. If a backup file got out, a computer could guess a short number quickly, so a few words is much safer.';
  if (p.length < 12) return 'OK. A longer phrase of a few words is stronger.';
  return 'Strong length.';
}
