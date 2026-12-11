/** Inbound signature checks, one per provider scheme. Every comparison is constant time. */
import { timingSafeEqual } from '../lib/crypto';
import { hmacHex } from '../lib/hmac';
import { signOne, SECRET_PREFIX } from './signing';

export const TOLERANCE_SECONDS = 5 * 60;

const fresh = (timestamp: string, now: number) =>
  Math.abs(now / 1000 - Number(timestamp)) <= TOLERANCE_SECONDS && timestamp !== '';

/** `a=1,b=2` into pairs; a key may repeat (Stripe sends one `v1` per active secret). */
const pairs = (header: string): [string, string][] =>
  header.split(',').map((part) => {
    const [key = '', ...rest] = part.split('=');
    return [key.trim(), rest.join('=').trim()];
  });

const anyMatches = (candidates: string[], expected: string) =>
  candidates.reduce((found, candidate) => timingSafeEqual(candidate, expected) || found, false);

/** `Stripe-Signature: t=<unix>,v1=<hex HMAC of "t.body">` */
export async function validStripe(header: string, body: string, secret: string, now: number): Promise<boolean> {
  const parts = pairs(header);
  const timestamp = parts.find(([key]) => key === 't')?.[1] ?? '';
  if (!fresh(timestamp, now)) return false;
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
  return anyMatches(signatures, await hmacHex(secret, `${timestamp}.${body}`));
}

export interface MercadoPagoRequest {
  signature: string;
  requestId: string;
  /** The `data.id` query parameter of the notification. */
  dataId: string;
}

/** `x-signature: ts=<time>,v1=<hex HMAC of "id:…;request-id:…;ts:…;">`; absent parts are left out. */
export async function validMercadoPago(request: MercadoPagoRequest, secret: string): Promise<boolean> {
  const parts = new Map(pairs(request.signature));
  const timestamp = parts.get('ts') ?? '';
  const signature = parts.get('v1') ?? '';
  if (!timestamp || !signature) return false;
  const id = request.dataId ? `id:${request.dataId.toLowerCase()};` : '';
  const requestId = request.requestId ? `request-id:${request.requestId};` : '';
  return timingSafeEqual(signature, await hmacHex(secret, `${id}${requestId}ts:${timestamp};`));
}

/** `X-Hub-Signature-256: sha256=<hex HMAC of body with the app secret>` */
export async function validMeta(header: string, body: string, appSecret: string): Promise<boolean> {
  return timingSafeEqual(header, `sha256=${await hmacHex(appSecret, body)}`);
}

export interface StandardHeaders {
  id: string;
  timestamp: string;
  signature: string;
}

/** Standard Webhooks, for senders without a scheme of their own. */
export async function validStandard(
  headers: StandardHeaders,
  body: string,
  secret: string,
  now: number,
): Promise<boolean> {
  if (!secret.startsWith(SECRET_PREFIX) || !headers.id || !fresh(headers.timestamp, now)) return false;
  const expected = await signOne(secret, headers.id, Number(headers.timestamp), body);
  return anyMatches(headers.signature.split(' '), expected);
}
