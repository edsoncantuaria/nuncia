import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { client, createWorld, signUp, type World } from '../helpers/app';
import { doubleProviders, type ProviderCall } from '../helpers/providers';
import { mercadoPagoHeaders, stripeHeaders } from '../helpers/sign';

const ENV = {
  STRIPE_SECRET_KEY: 'sk_test_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_billing',
  MERCADO_PAGO_ACCESS_TOKEN: 'mp-token',
  MERCADO_PAGO_WEBHOOK_SECRET: 'mp-secret',
  PLAN_STUDIO_PRICE_CENTS: '120000',
  PLAN_AGENCY_PRICE_CENTS: '360000',
};

let world: World;
let ana: Awaited<ReturnType<typeof signUp>>;
let calls: ProviderCall[];
let remote: Record<string, unknown>;

beforeEach(async () => {
  world = await createWorld(ENV);
  ana = await signUp(world);
  calls = doubleProviders(world, (call) => {
    if (call.url.includes('stripe')) return { id: 'cs_1', url: 'https://checkout.stripe.com/c/cs_1' };
    if (call.url.endsWith('/preferences')) return { id: 'pref_1', init_point: 'https://mp.test/pref_1' };
    return remote;
  });
});
afterEach(async () => {
  await world.close();
});

interface Summary {
  enabled: boolean;
  plan: string;
  until: number | null;
  orders: { paidCents: number; status: string }[];
}
const summary = async () => (await ana.call<Summary>('GET', '/api/billing')).body;

const checkout = (extra: Record<string, unknown> = {}) =>
  ana.call<{ url: string; error?: string }>('POST', '/api/billing/checkout', {
    plan: 'studio',
    provider: 'stripe',
    installments: 1,
    ...extra,
  });

const paymentId = (index = -1) => new URLSearchParams(calls.at(index)?.body).get('client_reference_id') ?? '';

const stripeEvent = (type: string, object: Record<string, unknown>, secret = 'whsec_billing') => {
  const body = JSON.stringify({ type, data: { object } });
  return world.request('POST', '/billing/webhooks/stripe', body, stripeHeaders(secret, body, world.time));
};

const paid = (id: string, amount: number) =>
  stripeEvent('checkout.session.completed', {
    id: 'cs_1',
    payment_status: 'paid',
    amount_total: amount,
    currency: 'brl',
    payment_intent: `pi_${id}`,
    metadata: { payment_id: id },
  });

describe('checkout', () => {
  it('asks Stripe for instalments and Mercado Pago for the chosen maximum', async () => {
    expect((await checkout({ installments: 12 })).body.url).toContain('checkout.stripe.com');
    const form = new URLSearchParams(calls[0]?.body);
    expect(form.get('payment_method_options[card][installments][enabled]')).toBe('true');
    expect(form.get('line_items[0][price_data][unit_amount]')).toBe('120000');
    await checkout({ provider: 'mercado-pago', installments: 6 });
    expect(JSON.parse(calls[1]?.body ?? '{}')).toMatchObject({
      items: [{ unit_price: 1200, currency_id: 'BRL' }],
      payment_methods: { installments: 6 },
    });
  });

  it('refuses 13 instalments, a too small part and a part leaving a crumb', async () => {
    expect((await checkout({ installments: 13 })).status).toBe(400);
    expect((await checkout({ amountCents: 100 })).status).toBe(400);
    expect((await checkout({ amountCents: 119_900 })).status).toBe(400);
    expect((await checkout({ amountCents: 120_001 })).status).toBe(400);
  });

  it('is unavailable, and limits nothing, where billing is not configured', async () => {
    world.services.env.PLAN_STUDIO_PRICE_CENTS = undefined;
    world.services.env.PLAN_AGENCY_PRICE_CENTS = undefined;
    expect((await checkout()).status).toBe(503);
    expect((await summary()).enabled).toBe(false);
    for (let i = 0; i < 4; i += 1) await ana.destination();
    expect((await ana.call<unknown[]>('GET', '/api/destinations')).status).toBe(200);
  });
});

describe('billing webhooks', () => {
  it('rejects an unsigned or wrongly signed notification and changes nothing', async () => {
    await checkout();
    const object = { payment_status: 'paid', amount_total: 120_000, metadata: { payment_id: paymentId() } };
    expect((await stripeEvent('checkout.session.completed', object, 'whsec_wrong')).status).toBe(401);
    expect((await world.request('POST', '/billing/webhooks/stripe', '{}')).status).toBe(401);
    expect((await world.request('POST', '/billing/webhooks/mercado-pago?data.id=1', '{}')).status).toBe(401);
    expect((await summary()).plan).toBe('free');
  });

  it('starts the plan only when both parts are paid, once however often it is told', async () => {
    await checkout({ amountCents: 50_000 });
    const first = paymentId();
    await paid(first, 50_000);
    expect(await summary()).toMatchObject({ plan: 'free', orders: [{ paidCents: 50_000, status: 'open' }] });
    await checkout({ installments: 3 });
    const second = paymentId();
    expect(new URLSearchParams(calls.at(-1)?.body).get('line_items[0][price_data][unit_amount]')).toBe('70000');
    await paid(second, 70_000);
    const done = await summary();
    expect(done).toMatchObject({ plan: 'studio', orders: [{ paidCents: 120_000, status: 'paid' }] });
    await paid(second, 70_000);
    expect((await summary()).until).toBe(done.until);
  });

  it('refuses an amount that differs from the payment', async () => {
    await checkout();
    expect((await paid(paymentId(), 100)).status).toBe(409);
    expect((await summary()).plan).toBe('free');
  });

  it('takes the plan back on a full refund', async () => {
    await checkout();
    const id = paymentId();
    await paid(id, 120_000);
    await stripeEvent('charge.refunded', { refunded: true, metadata: { payment_id: id } });
    expect(await summary()).toMatchObject({ plan: 'free', orders: [{ paidCents: 0, status: 'open' }] });
  });

  it('applies a Mercado Pago approval read from the API', async () => {
    await checkout({ provider: 'mercado-pago' });
    const reference = (JSON.parse(calls[0]?.body ?? '{}') as { external_reference: string }).external_reference;
    remote = {
      id: 55,
      status: 'approved',
      transaction_amount: 1200,
      currency_id: 'BRL',
      external_reference: reference,
    };
    const response = await world.request(
      'POST',
      '/billing/webhooks/mercado-pago?data.id=55&type=payment',
      '{}',
      mercadoPagoHeaders('mp-secret', '55', world.time),
    );
    expect(response.status).toBe(200);
    expect((await summary()).plan).toBe('studio');
  });
});

describe('plan limits', () => {
  it('stops the free plan at three destinations and opens up after payment', async () => {
    for (let i = 0; i < 3; i += 1) await ana.destination();
    const input = { name: 'Fourth', url: 'https://hooks.example.com/4', types: ['order.created'] };
    expect((await ana.call('POST', '/api/destinations', input)).status).toBe(402);
    await checkout();
    await paid(paymentId(), 120_000);
    expect((await ana.call('POST', '/api/destinations', input)).status).toBe(201);
  });

  it('returns to the free limits when the year ends', async () => {
    await checkout();
    await paid(paymentId(), 120_000);
    world.time += 366 * 86_400_000;
    const login = await world.request('POST', '/api/auth/login', {
      email: 'ana@studio.test',
      password: 'a-long-password',
    });
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect((await client(world, cookie).call<Summary>('GET', '/api/billing')).body.plan).toBe('free');
  });

  it('limits members and API keys', async () => {
    const invite = (email: string) => ana.call('POST', '/api/members', { name: 'Bruno', email, role: 'viewer' });
    expect((await invite('b@studio.test')).status).toBe(201);
    expect((await invite('c@studio.test')).status).toBe(402);
    for (const name of ['one', 'two']) await ana.call('POST', '/api/keys', { name });
    expect((await ana.call('POST', '/api/keys', { name: 'three' })).status).toBe(402);
  });
});

describe('orders: cancel and receipt', () => {
  const orderId = async () => {
    const found = await ana.call<{ orders: { id: string }[] }>('GET', '/api/billing');
    return found.body.orders[0]?.id ?? '';
  };

  it('refuses to cancel while a checkout is live, cancels it once it expired, and opens a fresh order after', async () => {
    await checkout();
    const id = await orderId();
    const live = await ana.call<{ error: string }>('POST', `/api/billing/orders/${id}/cancel`, {});
    expect(live.status).toBe(409);
    expect(live.body.error).toBe('order_checkout_active');
    world.time += 25 * 3_600_000;
    expect((await ana.call('POST', `/api/billing/orders/${id}/cancel`, {})).status).toBe(200);
    expect((await summary()).orders[0]?.status).toBe('cancelled');
    expect((await ana.call('POST', `/api/billing/orders/${id}/cancel`, {})).status).toBe(409);
    await checkout();
    expect((await summary()).orders).toHaveLength(2);
  });

  it('never cancels an order that has a payment, and gives a receipt for it', async () => {
    await checkout({ amountCents: 60000 });
    const id = await orderId();
    await paid(paymentId(), 60000);
    const refused = await ana.call<{ error: string }>('POST', `/api/billing/orders/${id}/cancel`, {});
    expect(refused.body.error).toBe('order_has_payments');
    const receipt = await ana.call<{ paidCents: number; payments: { provider: string; amountCents: number }[] }>(
      'GET',
      `/api/billing/orders/${id}/receipt`,
    );
    expect(receipt.body).toMatchObject({ paidCents: 60000, payments: [{ provider: 'stripe', amountCents: 60000 }] });
  });

  it('keeps orders and receipts inside their workspace', async () => {
    await checkout();
    const id = await orderId();
    const eve = client(world, (await signUp(world, 'eve@other.test')).cookie);
    expect((await eve.call('POST', `/api/billing/orders/${id}/cancel`, {})).status).toBe(404);
    expect((await eve.call('GET', `/api/billing/orders/${id}/receipt`)).status).toBe(404);
  });
});
