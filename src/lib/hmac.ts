import { toBase64, toHex, utf8 } from './encoding';

async function mac(key: Uint8Array<ArrayBuffer>, data: string): Promise<ArrayBuffer> {
  const imported = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', imported, utf8(data));
}

export const hmacHex = async (secret: string, data: string): Promise<string> => toHex(await mac(utf8(secret), data));

export const hmacBase64 = async (key: Uint8Array<ArrayBuffer>, data: string): Promise<string> =>
  toBase64(await mac(key, data));
