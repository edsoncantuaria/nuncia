import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { client, createWorld, signUp, type World } from '../helpers/app';
import { INBOUND_SECRET, standardHeaders } from '../helpers/sign';

let world: World;
let ana: Awaited<ReturnType<typeof signUp>>;

beforeEach(async () => {
  world = await createWorld();
  ana = await signUp(world);
});
afterEach(async () => {
  await world.close();
});

async function delivery() {
  const destination = await ana.destination();
  const sent = await ana.call<{ id: string }>('POST', '/api/deliveries/test', { destinationId: destination.id });
  return { destination, id: sent.body.id };
}

const tokenIn = (url: string) => url.split('#')[1] ?? '';

async function join(role: 'operator' | 'viewer', email: string) {
  await ana.call('POST', '/api/members', { name: 'Bruno', email, role });
  const token = tokenIn(world.mails.at(-1)?.text.trim() ?? '');
  await world.request('POST', '/api/auth/reset', { token, password: 'bruno-password-1' });
  const login = await world.request('POST', '/api/auth/login', { email, password: 'bruno-password-1' });
  return client(world, (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '');
}

describe('proof of delivery', () => {
  const create = async (id: string) =>
    tokenIn((await ana.call<{ url: string }>('POST', `/api/deliveries/${id}/proofs`, { ttlDays: 1 })).body.url);
  const read = async (token: string) => world.request('GET', `/api/proof/${token}`);

  it('shows attempts and a digest, never the payload or a secret', async () => {
    const { id, destination } = await delivery();
    const response = await read(await create(id));
    const text = await response.text();
    expect(response.status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({ id, attempts: [{ code: 200 }] });
    expect(text).not.toContain('"test":true');
    expect(text).not.toContain(destination.secret);
  });

  it('expires and can be revoked', async () => {
    const { id } = await delivery();
    const first = await create(id);
    world.time += 25 * 3_600_000;
    expect((await read(first)).status).toBe(404);
    const second = await create(id);
    await ana.call('DELETE', `/api/deliveries/${id}/proofs`);
    expect((await read(second)).status).toBe(404);
  });
});

describe('roles and ownership', () => {
  it('lets an operator send but not manage', async () => {
    const { id, destination } = await delivery();
    const bruno = await join('operator', 'bruno@studio.test');
    expect((await bruno.call('POST', `/api/deliveries/${id}/redeliver`, {})).status).toBe(200);
    expect((await bruno.call('DELETE', `/api/destinations/${destination.id}`)).status).toBe(403);
    expect((await bruno.call('POST', '/api/keys', { name: 'mine' })).status).toBe(403);
    expect((await bruno.call<{ inbound: string | null }>('GET', '/api/connectors')).body.inbound).toBeNull();
  });

  it('keeps a viewer read only until access is removed', async () => {
    const { id } = await delivery();
    const viewer = await join('viewer', 'maria@studio.test');
    expect((await viewer.call('GET', '/api/timetable')).status).toBe(200);
    expect((await viewer.call('POST', `/api/deliveries/${id}/redeliver`, {})).status).toBe(403);
    expect((await viewer.call('GET', '/api/export/csv')).status).toBe(403);
    const members = (await ana.call<{ id: string; role: string }[]>('GET', '/api/members')).body;
    const member = members.find((m) => m.role === 'viewer');
    await ana.call('DELETE', `/api/members/${member?.id}`);
    expect((await viewer.call('GET', '/api/timetable')).status).toBe(401);
  });

  it('never exposes another workspace', async () => {
    const { id, destination } = await delivery();
    const other = await signUp(world, 'other@studio.test');
    expect((await other.call('GET', `/api/deliveries/${id}`)).status).toBe(404);
    expect((await other.call('POST', `/api/deliveries/${id}/redeliver`, {})).status).toBe(404);
    expect((await other.call('POST', `/api/deliveries/${id}/proofs`, { ttlDays: 1 })).status).toBe(404);
    expect((await other.call('DELETE', `/api/destinations/${destination.id}`)).status).toBe(404);
    expect((await other.call('POST', '/api/deliveries/redeliver', { ids: [id] })).body).toEqual({ queued: 0 });
  });
});

describe('connectors', () => {
  const inboundUrl = async () => {
    const found = await ana.call<{ inbound: string; workspaceId: string }>('GET', '/api/connectors');
    world.services.env.CONNECTORS_WORKSPACE_ID = found.body.workspaceId;
    world.services.env.INBOUND_SIGNING_SECRET = INBOUND_SECRET;
    return found.body.inbound.replace('http://nuncia.test', '').replace('{connector}', 'pix');
  };

  const post = async (url: string, payload: unknown) => {
    const body = JSON.stringify(payload);
    return world.request('POST', url, body, await standardHeaders(INBOUND_SECRET, body, world.time));
  };

  it('relays a sample and an inbound payload to subscribed destinations', async () => {
    await ana.destination(['pix.received']);
    expect((await ana.call('POST', '/api/connectors/pix/run', {})).body).toEqual({ deliveredTo: 1 });
    const response = await post(await inboundUrl(), { pix: [{ txid: 't1', valor: '10.50' }] });
    await Promise.all(world.background);
    expect(response.status).toBe(202);
    expect(world.received.at(-1)?.body).toContain('"amount":1050');
  });

  it('rejects a payload outside the contract and a replaced address', async () => {
    const url = await inboundUrl();
    expect((await post(url, { nothing: true })).status).toBe(400);
    await ana.call('POST', '/api/connectors/token', {});
    expect((await post(url, { pix: [] })).status).toBe(404);
  });
});

describe('account data', () => {
  it('exports the attempts and records who did it', async () => {
    const { id } = await delivery();
    const csv = await ana.call<string>('GET', '/api/export/csv');
    expect(csv.body).toContain('message,type,destination,attempt,time,status,ms');
    expect(csv.body).toContain(id);
    const audit = (await ana.call<{ action: string }[]>('GET', '/api/audit')).body;
    expect(audit.map((a) => a.action)).toContain('exported');
  });

  it('deletes everything only with the confirmation word and the password', async () => {
    await delivery();
    const remove = (confirm: string, password: string) => ana.call('DELETE', '/api/account', { confirm, password });
    expect((await remove('delete', 'a-long-password')).status).toBe(400);
    expect((await remove('DELETE', 'wrong')).status).toBe(400);
    expect((await remove('DELETE', 'a-long-password')).status).toBe(200);
    const login = await world.request('POST', '/api/auth/login', {
      email: 'ana@studio.test',
      password: 'a-long-password',
    });
    expect(login.status).toBe(401);
  });

  it('stores a quote request and mails the operator', async () => {
    const quoting = await createWorld({ OPERATOR_EMAIL: 'owner@nuncia.test' });
    const send = (what: string) => quoting.request('POST', '/api/quote', { name: 'Ana', email: 'a@b.test', what });
    expect((await send('short')).status).toBe(400);
    expect((await send('Connect my store to the billing system.')).status).toBe(201);
    expect(quoting.mails[0]?.to).toBe('owner@nuncia.test');
    await quoting.close();
  });
});
