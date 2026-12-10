import { fromBase64, toBase64, toHex, utf8 } from './encoding';

const ITERATIONS = 100_000;

async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const key = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveBits']);
  const params = { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS };
  return toBase64(await crypto.subtle.deriveBits(params, key, 256));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${toBase64(salt)}$${await derive(password, salt)}`;
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'pbkdf2' || !salt || !hash) return false;
  return timingSafeEqual(await derive(password, fromBase64(salt)), hash);
}

export async function sha256Hex(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', utf8(value)));
}

export const randomToken = (bytes = 32): string => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

export const newId = (prefix: string): string => `${prefix}_${randomToken(12)}`;

/** Secrets must be readable again to sign, so they are sealed with AES-GCM instead of hashed. */
async function dataKey(secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest('SHA-256', utf8(secret));
  return crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function seal(plain: string, keyMaterial: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await dataKey(keyMaterial), utf8(plain));
  return `${toBase64(iv)}.${toBase64(cipher)}`;
}

export async function unseal(sealed: string, keyMaterial: string): Promise<string> {
  const [iv = '', cipher = ''] = sealed.split('.');
  const params = { name: 'AES-GCM', iv: fromBase64(iv) };
  const plain = await crypto.subtle.decrypt(params, await dataKey(keyMaterial), fromBase64(cipher));
  return new TextDecoder().decode(plain);
}
