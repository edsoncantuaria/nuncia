/** Demonstration proof shown without an account. Signed in the browser with a published demo secret. */
import { signOne, SECRET_PREFIX } from '../../domain/signing';
import { toBase64, toHex, utf8 } from '../../lib/encoding';
import type { Proof } from './proof-types';

export const SAMPLE_SECRET = SECRET_PREFIX + toBase64(utf8('nuncia-demonstration-secret'));

export async function sampleProof(): Promise<Proof> {
  const at = (h: number, m: number, s: number) => Date.UTC(2026, 11, 10, h, m, s);
  const body = JSON.stringify({
    type: 'row.appended',
    timestamp: '2026-12-10T11:20:00.000Z',
    data: { sheet: 'cashflow-demo', row: 218 },
  });
  const id = 'msg_sample';
  const last = at(11, 25, 30);
  const timestamp = Math.floor(last / 1000);
  return {
    id,
    type: 'row.appended',
    status: 'delivered',
    nextAt: null,
    createdAt: at(11, 20, 0),
    demo: true,
    expiresAt: at(11, 20, 0) + 7 * 86_400_000,
    destination: { name: 'Finance sheet bridge', url: 'https://sheets-bridge.example.org/rows' },
    attempts: [
      { at: at(11, 20, 0), code: 429, ms: 31 },
      { at: at(11, 20, 30), code: 429, ms: 28 },
      { at: last, code: 200, ms: 702 },
    ],
    digest: toHex(await crypto.subtle.digest('SHA-256', utf8(body))),
    signed: { timestamp, signature: await signOne(SAMPLE_SECRET, id, timestamp, body) },
  };
}
