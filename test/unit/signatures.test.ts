import { describe, expect, it } from 'vitest';
import { validMercadoPago, validMeta, validStandard, validStripe } from '../../src/domain/provider-signatures';
import { INBOUND_SECRET, mercadoPagoHeaders, metaHeaders, standardHeaders, stripeHeaders } from '../helpers/sign';

const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const BODY = '{"id":"evt_1"}';

describe('Stripe-Signature', () => {
  const header = stripeHeaders('whsec_a', BODY, NOW)['stripe-signature'];

  it('accepts the signed body and refuses a changed body, secret or header', async () => {
    expect(await validStripe(header, BODY, 'whsec_a', NOW)).toBe(true);
    expect(await validStripe(header, `${BODY} `, 'whsec_a', NOW)).toBe(false);
    expect(await validStripe(header, BODY, 'whsec_b', NOW)).toBe(false);
    expect(await validStripe('', BODY, 'whsec_a', NOW)).toBe(false);
  });

  it('refuses an old timestamp', async () => {
    expect(await validStripe(header, BODY, 'whsec_a', NOW + 301_000)).toBe(false);
  });

  it('accepts any of several v1 signatures during a secret roll', async () => {
    expect(await validStripe(`${header},v1=00`, BODY, 'whsec_a', NOW)).toBe(true);
  });
});

describe('Mercado Pago x-signature', () => {
  const headers = mercadoPagoHeaders('mp-secret', 'ABC123', NOW);
  const request = { signature: headers['x-signature'], requestId: headers['x-request-id'], dataId: 'ABC123' };

  it('covers the payment id, the request id and the time', async () => {
    expect(await validMercadoPago(request, 'mp-secret')).toBe(true);
    expect(await validMercadoPago({ ...request, dataId: '999' }, 'mp-secret')).toBe(false);
    expect(await validMercadoPago({ ...request, requestId: 'other' }, 'mp-secret')).toBe(false);
    expect(await validMercadoPago({ ...request, signature: '' }, 'mp-secret')).toBe(false);
    expect(await validMercadoPago(request, 'wrong')).toBe(false);
  });
});

describe('X-Hub-Signature-256', () => {
  const header = metaHeaders('app-secret', BODY)['x-hub-signature-256'];

  it('is the app-secret HMAC of the raw body', async () => {
    expect(await validMeta(header, BODY, 'app-secret')).toBe(true);
    expect(await validMeta(header, '{}', 'app-secret')).toBe(false);
    expect(await validMeta('', BODY, 'app-secret')).toBe(false);
  });
});

describe('Standard Webhooks inbound', () => {
  it('checks signature, age and the shape of the secret', async () => {
    const signed = await standardHeaders(INBOUND_SECRET, BODY, NOW);
    const headers = {
      id: signed['webhook-id'],
      timestamp: signed['webhook-timestamp'],
      signature: signed['webhook-signature'],
    };
    expect(await validStandard(headers, BODY, INBOUND_SECRET, NOW)).toBe(true);
    expect(await validStandard(headers, '{}', INBOUND_SECRET, NOW)).toBe(false);
    expect(await validStandard(headers, BODY, INBOUND_SECRET, NOW + 301_000)).toBe(false);
    expect(await validStandard(headers, BODY, 'plain-text', NOW)).toBe(false);
  });
});
