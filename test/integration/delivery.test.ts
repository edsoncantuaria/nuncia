import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signOne } from '../../src/domain/signing';
import { deliverDue } from '../../src/services/delivery';
import { verify } from '../../sdk/typescript/index';
import { createWorld, signUp, type World } from '../helpers/app';

let world: World;
let ana: Awaited<ReturnType<typeof signUp>>;
let destination: { id: string; secret: string };

beforeEach(async () => {
  world = await createWorld();
  ana = await signUp(world);
  destination = await ana.destination();
});
afterEach(async () => {
  await world.close();
});

interface Detail {
  status: string;
  nextAt: number | null;
  attempts: { code: number; signature: string; responseBody: string }[];
}

const test = () =>
  ana.call<{ id: string; code: number }>('POST', '/api/deliveries/test', { destinationId: destination.id });
const detail = async (id: string) => (await ana.call<Detail>('GET', `/api/deliveries/${id}`)).body;
const advance = async (ms: number) => {
  world.time += ms;
  return deliverDue(world.services);
};

describe('signed delivery', () => {
  it('signs the request so the SDK accepts it', async () => {
    await test();
    const sent = world.received[0];
    const event = await verify(sent?.body ?? '', sent?.headers ?? {}, destination.secret, { now: () => world.time });
    expect(event).toMatchObject({ type: 'order.created', data: { test: true } });
  });

  it('carries both signatures for 24 hours after a rotation', async () => {
    const rotated = await ana.call<{ secret: string }>('POST', `/api/destinations/${destination.id}/rotate`, {});
    await test();
    const header = world.received[0]?.headers['webhook-signature'] ?? '';
    const id = world.received[0]?.headers['webhook-id'] ?? '';
    const timestamp = Number(world.received[0]?.headers['webhook-timestamp']);
    const body = world.received[0]?.body ?? '';
    expect(header.split(' ')).toEqual([
      await signOne(rotated.body.secret, id, timestamp, body),
      await signOne(destination.secret, id, timestamp, body),
    ]);
    world.time += 25 * 3_600_000;
    await test();
    expect(world.received[1]?.headers['webhook-signature']?.split(' ')).toHaveLength(1);
  });
});

describe('retry queue', () => {
  it('retries after 30 s and 5 min, then records the delivery', async () => {
    world.answers = [503, 502];
    const { body } = await test();
    expect(await detail(body.id)).toMatchObject({ status: 'retrying', nextAt: world.time + 30_000 });
    expect(await advance(29_000)).toBe(0);
    expect(await advance(1_000)).toBe(1);
    expect(await advance(5 * 60_000)).toBe(1);
    const done = await detail(body.id);
    expect(done.status).toBe('delivered');
    expect(done.attempts.map((a) => a.code)).toEqual([503, 502, 200]);
  });

  it('gives up after the seventh failure', async () => {
    world.answers = Array(10).fill(500);
    const { body } = await test();
    for (let i = 0; i < 8; i += 1) await advance(11 * 3_600_000);
    const done = await detail(body.id);
    expect([done.status, done.attempts.length, done.nextAt]).toEqual(['failed', 7, null]);
  });

  it('stops at once on 410 Gone', async () => {
    world.answers = [410];
    const { body } = await test();
    expect((await detail(body.id)).status).toBe('failed');
  });

  it('never sends the same due message twice in parallel', async () => {
    world.answers = [500];
    await test();
    world.time += 60_000;
    await Promise.all([deliverDue(world.services), deliverDue(world.services)]);
    expect(world.received).toHaveLength(2);
  });

  it('holds events of a paused destination and sends them after resuming', async () => {
    world.answers = [500];
    await test();
    await ana.call('POST', `/api/destinations/${destination.id}/pause`, {});
    expect(await advance(60_000)).toBe(0);
    await ana.call('POST', `/api/destinations/${destination.id}/resume`, {});
    expect(await advance(1)).toBe(1);
  });

  it('cancels pending retries when the destination is deleted', async () => {
    world.answers = [500];
    const { body } = await test();
    await ana.call('DELETE', `/api/destinations/${destination.id}`);
    expect(await advance(3_600_000)).toBe(0);
    expect((await detail(body.id)).status).toBe('cancelled');
  });
});

describe('redelivery', () => {
  it('sends again with the same webhook-id', async () => {
    const { body } = await test();
    await ana.call('POST', `/api/deliveries/${body.id}/redeliver`, {});
    expect(world.received.map((r) => r.headers['webhook-id'])).toEqual([body.id, body.id]);
  });

  it('redelivers exactly the unfinished messages that were confirmed', async () => {
    world.answers = [410, 500];
    const failed = (await test()).body.id;
    const retrying = (await test()).body.id;
    const delivered = (await test()).body.id;
    const result = await ana.call('POST', '/api/deliveries/redeliver', { ids: [failed, retrying, delivered] });
    expect(result.body).toEqual({ queued: 2 });
    expect((await detail(failed)).status).toBe('delivered');
    expect((await detail(delivered)).attempts).toHaveLength(1);
  });

  it('is refused for a paused destination', async () => {
    const { body } = await test();
    await ana.call('POST', `/api/destinations/${destination.id}/pause`, {});
    expect((await ana.call('POST', `/api/deliveries/${body.id}/redeliver`, {})).status).toBe(409);
  });
});

describe('scheduled retry control', () => {
  it('cancels a scheduled retry, keeps the log, and lets a person redeliver by hand', async () => {
    world.answers = [503];
    const { body } = await test();
    const cancelled = await ana.call('POST', `/api/deliveries/${body.id}/cancel`, {});
    expect(cancelled.status).toBe(200);
    expect(await detail(body.id)).toMatchObject({ status: 'cancelled', nextAt: null });
    expect(await advance(10 * 60_000)).toBe(0);
    expect(world.received).toHaveLength(1);
    const again = await ana.call<{ code: number }>('POST', `/api/deliveries/${body.id}/redeliver`, {});
    expect(again.body.code).toBe(200);
    expect((await detail(body.id)).status).toBe('delivered');
  });

  it('moves the next attempt and refuses a message that has nothing scheduled', async () => {
    world.answers = [503];
    const { body } = await test();
    const moved = await ana.call<{ nextAt: number }>('POST', `/api/deliveries/${body.id}/reschedule`, { minutes: 60 });
    expect(moved.body.nextAt).toBe(world.time + 60 * 60_000);
    expect(await advance(59 * 60_000)).toBe(0);
    expect(await advance(60_000)).toBe(1);
    const done = await ana.call<{ error: string }>('POST', `/api/deliveries/${body.id}/cancel`, {});
    expect(done.status).toBe(409);
    expect(done.body.error).toBe('not_scheduled');
    const bad = await ana.call('POST', `/api/deliveries/${body.id}/reschedule`, { minutes: 0 });
    expect(bad.status).toBe(400);
  });

  it('keeps other workspaces out and records both actions in the audit', async () => {
    world.answers = [503];
    const { body } = await test();
    const eve = await signUp(world, 'eve@other.test');
    expect((await eve.call('POST', `/api/deliveries/${body.id}/cancel`, {})).status).toBe(404);
    expect((await eve.call('POST', `/api/deliveries/${body.id}/reschedule`, { minutes: 5 })).status).toBe(404);
    await ana.call('POST', `/api/deliveries/${body.id}/reschedule`, { minutes: 5 });
    await ana.call('POST', `/api/deliveries/${body.id}/cancel`, {});
    const audit = await ana.call<{ action: string }[]>('GET', '/api/audit');
    const actions = audit.body.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['retry_rescheduled', 'retry_cancelled']));
  });
});

describe('publish API', () => {
  const publish = (key: string, body: unknown) =>
    world.request('POST', '/v1/events', body, { authorization: `Bearer ${key}` });
  const newKey = async () => (await ana.call<{ key: string }>('POST', '/api/keys', { name: 'server' })).body.key;

  it('delivers to subscribed destinations only, once per idempotency key', async () => {
    const key = await newKey();
    await ana.destination(['pix.received'], 'https://other.example.com/in');
    const event = { type: 'order.created', data: { order_id: 'ord_1' }, idempotencyKey: 'ord_1' };
    const first = (await (await publish(key, event)).json()) as { messages: { id: string }[] };
    const second = (await (await publish(key, event)).json()) as { messages: { duplicate: boolean }[] };
    await Promise.all(world.background);
    expect(first.messages).toHaveLength(1);
    expect(second.messages[0]).toMatchObject({ id: first.messages[0]?.id, duplicate: true });
    expect(world.received).toHaveLength(1);
  });

  it('rejects a revoked or unknown key and a malformed event', async () => {
    const key = await newKey();
    expect((await publish('mk_unknown', { type: 'order.created', data: {} })).status).toBe(401);
    expect((await publish(key, { type: 'Order Created', data: {} })).status).toBe(400);
    const [stored] = (await ana.call<{ id: string }[]>('GET', '/api/keys')).body;
    await ana.call('DELETE', `/api/keys/${stored?.id}`);
    expect((await publish(key, { type: 'order.created', data: {} })).status).toBe(401);
  });
});

describe('destination validation', () => {
  const add = (url: string, types = ['order.created']) =>
    ana.call('POST', '/api/destinations', { name: 'X1', url, types });

  it('accepts only public https addresses and at least one event', async () => {
    for (const url of ['http://example.com', 'https://127.0.0.1/x', 'https://localhost/x', 'https://192.168.0.1/x']) {
      expect((await add(url)).status, url).toBe(400);
    }
    expect((await add('https://example.com/x', [])).status).toBe(400);
  });

  it('shows the secret once and only its tail afterwards', async () => {
    const list = await ana.call('GET', '/api/destinations');
    expect(JSON.stringify(list.body)).not.toContain(destination.secret);
    expect(JSON.stringify(list.body)).toContain(destination.secret.slice(-4));
  });
});
