/** Verifies a Nuncia (Standard Webhooks) request. No dependencies: Web Crypto only. */
export interface VerifyOptions {
  /** Accepted clock difference in seconds. */
  tolerance?: number;
  now?: () => number;
}

export class WebhookVerificationError extends Error {}

type HeaderSource = Headers | Record<string, string | string[] | undefined>;

function read(headers: HeaderSource, name: string): string {
  const value = headers instanceof Headers ? headers.get(name) : headers[name];
  if (typeof value !== 'string' || !value) throw new WebhookVerificationError(`missing header ${name}`);
  return value;
}

const decode = (value: string) => new Uint8Array(Array.from(atob(value), (c) => c.charCodeAt(0)));

/** Returns the parsed event, or throws when the body, the signature or the timestamp is wrong. */
export async function verify(
  rawBody: string,
  headers: HeaderSource,
  secret: string,
  { tolerance = 300, now = Date.now }: VerifyOptions = {},
): Promise<unknown> {
  const id = read(headers, 'webhook-id');
  const timestamp = Number(read(headers, 'webhook-timestamp'));
  if (!(Math.abs(now() / 1000 - timestamp) <= tolerance)) throw new WebhookVerificationError('old timestamp');

  const algorithm = { name: 'HMAC', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('raw', decode(secret.replace(/^whsec_/, '')), algorithm, false, ['verify']);
  const content = new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`);

  for (const candidate of read(headers, 'webhook-signature').split(' ')) {
    const [version, value] = candidate.split(',');
    if (version !== 'v1' || !value) continue;
    // crypto.subtle.verify compares in constant time.
    if (await crypto.subtle.verify('HMAC', key, decode(value), content)) return JSON.parse(rawBody);
  }
  throw new WebhookVerificationError('bad signature');
}
