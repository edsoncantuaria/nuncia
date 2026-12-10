/** Standard Webhooks (https://www.standardwebhooks.com): HMAC-SHA256 of `id.timestamp.body`. */
import { fromBase64, toBase64, utf8 } from '../lib/encoding';

export const SECRET_PREFIX = 'whsec_';

export const newSigningSecret = (): string => SECRET_PREFIX + toBase64(crypto.getRandomValues(new Uint8Array(24)));

export async function signOne(secret: string, id: string, timestamp: number, body: string): Promise<string> {
  const bytes = fromBase64(secret.slice(SECRET_PREFIX.length));
  const key = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, utf8(`${id}.${timestamp}.${body}`));
  return `v1,${toBase64(mac)}`;
}

/** During a rotation window the header carries one signature per active secret. */
export async function signatureHeader(secrets: string[], id: string, timestamp: number, body: string): Promise<string> {
  const all = await Promise.all(secrets.map((secret) => signOne(secret, id, timestamp, body)));
  return all.join(' ');
}
