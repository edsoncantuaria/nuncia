/** Signs requests the way each provider does, with test secrets. */
import { createHmac } from 'node:crypto';
import { signOne } from '../../src/domain/signing';

export const INBOUND_SECRET = `whsec_${Buffer.from('inbound-test-secret-0123').toString('base64')}`;

const hex = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');

export async function standardHeaders(secret: string, body: string, now: number, id = 'msg_test_1') {
  const timestamp = Math.floor(now / 1000);
  return {
    'webhook-id': id,
    'webhook-timestamp': String(timestamp),
    'webhook-signature': await signOne(secret, id, timestamp, body),
  };
}

export function stripeHeaders(secret: string, body: string, now: number) {
  const timestamp = Math.floor(now / 1000);
  return { 'stripe-signature': `t=${timestamp},v1=${hex(secret, `${timestamp}.${body}`)}` };
}

export const metaHeaders = (secret: string, body: string) => ({ 'x-hub-signature-256': `sha256=${hex(secret, body)}` });

export function mercadoPagoHeaders(secret: string, dataId: string, now: number, requestId = 'req-1') {
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${now};`;
  return { 'x-signature': `ts=${now},v1=${hex(secret, manifest)}`, 'x-request-id': requestId };
}
