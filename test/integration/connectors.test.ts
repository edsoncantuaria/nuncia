import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWorld, signUp, type World } from '../helpers/app';
import { doubleProviders } from '../helpers/providers';
import { mercadoPagoHeaders, metaHeaders, stripeHeaders } from '../helpers/sign';

let world: World;
let ana: Awaited<ReturnType<typeof signUp>>;
let base: string;

beforeEach(async () => {
  world = await createWorld({
    STRIPE_SECRET_KEY: 'sk_test_x',
    STRIPE_CONNECTOR_WEBHOOK_SECRET: 'whsec_connector',
    MERCADO_PAGO_ACCESS_TOKEN: 'mp-token',
    MERCADO_PAGO_WEBHOOK_SECRET: 'mp-secret',
    WHATSAPP_APP_SECRET: 'app-secret',
    WHATSAPP_VERIFY_TOKEN: 'verify-me',
    WHATSAPP_ACCESS_TOKEN: 'wa-token',
    WHATSAPP_PHONE_NUMBER_ID: '10001',
  });
  ana = await signUp(world);
  const found = await ana.call<{ inbound: string; workspaceId: string }>('GET', '/api/connectors');
  world.services.env.CONNECTORS_WORKSPACE_ID = found.body.workspaceId;
  base = found.body.inbound.replace('http://nuncia.test', '');
});
afterEach(async () => {
  await world.close();
});

const url = (connector: string) => base.replace('{connector}', connector);
const sent = async () => {
  await Promise.all(world.background);
  return world.received.map((r) => JSON.parse(r.body) as { type: string; data: Record<string, unknown> });
};

describe('Stripe connector', () => {
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_1' } } });
  const post = (headers: Record<string, string>) => world.request('POST', url('stripe'), body, headers);

  it('refuses an unsigned request even with the right address', async () => {
    expect((await post({})).status).toBe(401);
    expect((await post(stripeHeaders('other', body, world.time))).status).toBe(401);
  });

  it('reads the session from the API and publishes once', async () => {
    await ana.destination(['payment.approved']);
    const calls = doubleProviders(world, () => ({
      id: 'cs_1',
      payment_status: 'paid',
      amount_total: 5000,
      currency: 'brl',
    }));
    expect((await post(stripeHeaders('whsec_connector', body, world.time))).status).toBe(202);
    expect((await post(stripeHeaders('whsec_connector', body, world.time))).status).toBe(202);
    expect(calls[0]?.url).toBe('https://api.stripe.com/v1/checkout/sessions/cs_1');
    expect(calls[0]?.headers.authorization).toBe('Bearer sk_test_x');
    expect(await sent()).toMatchObject([{ type: 'payment.approved', data: { payment_id: 'cs_1', amount: 5000 } }]);
  });
});

describe('Mercado Pago connector', () => {
  const body = JSON.stringify({ type: 'payment', action: 'payment.updated', data: { id: '77' } });
  const post = (headers: Record<string, string>) =>
    world.request('POST', `${url('mercado-pago')}?data.id=77&type=payment`, body, headers);

  it('verifies x-signature and publishes the payment as the API reports it', async () => {
    await ana.destination(['payment.approved']);
    const calls = doubleProviders(world, () => ({
      id: 77,
      status: 'approved',
      transaction_amount: 12.5,
      currency_id: 'BRL',
    }));
    expect((await post({})).status).toBe(401);
    expect((await post(mercadoPagoHeaders('mp-secret', '77', world.time))).status).toBe(202);
    expect(calls[0]?.url).toBe('https://api.mercadopago.com/v1/payments/77');
    expect(await sent()).toMatchObject([{ type: 'payment.approved', data: { amount: 1250, currency: 'BRL' } }]);
  });

  it('answers 502 when the API fails, so the provider retries', async () => {
    doubleProviders(world, () => new Response('no', { status: 500 }));
    expect((await post(mercadoPagoHeaders('mp-secret', '77', world.time))).status).toBe(502);
  });
});

describe('WhatsApp connector', () => {
  const body = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.1', status: 'delivered', recipient_id: '5521' }] } }] }],
  });

  it('answers the subscription handshake only with the verify token', async () => {
    const ask = (token: string) =>
      world.request('GET', `${url('whatsapp')}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=424242`);
    expect(await (await ask('verify-me')).text()).toBe('424242');
    expect((await ask('wrong')).status).toBe(403);
  });

  it('verifies X-Hub-Signature-256 and turns statuses into events', async () => {
    await ana.destination(['message.delivered']);
    expect((await world.request('POST', url('whatsapp'), body)).status).toBe(401);
    const response = await world.request('POST', url('whatsapp'), body, metaHeaders('app-secret', body));
    expect(response.status).toBe(202);
    expect(await sent()).toMatchObject([{ type: 'message.delivered', data: { id: 'wamid.1', recipient: '5521' } }]);
  });

  it('sends a message through the Cloud API with an API key of the connector workspace', async () => {
    const calls = doubleProviders(world, () => ({ messages: [{ id: 'wamid.out' }] }));
    const { key } = (await ana.call<{ key: string }>('POST', '/api/keys', { name: 'server' })).body;
    const send = (bearer: string) =>
      world.request(
        'POST',
        '/v1/whatsapp/messages',
        { to: '5521999990000', text: 'Order ready' },
        { authorization: `Bearer ${bearer}` },
      );
    expect(await (await send(key)).json()).toEqual({ id: 'wamid.out' });
    expect(calls[0]?.url).toBe('https://graph.facebook.com/v23.0/10001/messages');
    expect(JSON.parse(calls[0]?.body ?? '{}')).toMatchObject({ messaging_product: 'whatsapp', type: 'text' });
    expect((await send('mk_wrong')).status).toBe(401);
    world.services.env.CONNECTORS_WORKSPACE_ID = 'ws_someone_else';
    expect((await send(key)).status).toBe(403);
  });
});

describe('project credentials', () => {
  it('stay closed until the operator names the workspace, and to every other workspace', async () => {
    const body = '{"entry":[]}';
    const post = () => world.request('POST', url('whatsapp'), body, metaHeaders('app-secret', body));
    world.services.env.CONNECTORS_WORKSPACE_ID = 'ws_someone_else';
    expect((await post()).status).toBe(403);
    world.services.env.CONNECTORS_WORKSPACE_ID = undefined;
    expect((await post()).status).toBe(503);
  });

  it('lists what is missing', async () => {
    world.services.env.INBOUND_SIGNING_SECRET = undefined;
    const list = await ana.call<{ connectors: { id: string; missing: string[] }[] }>('GET', '/api/connectors');
    const missing = Object.fromEntries(list.body.connectors.map((c) => [c.id, c.missing]));
    expect(missing.pix).toEqual(['INBOUND_SIGNING_SECRET']);
    expect(missing.stripe).toEqual([]);
  });
});
