import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DESTINATION_TEMPLATES,
  ECOSYSTEM_EMITS,
  ECOSYSTEM_EVENTS,
  ECOSYSTEM_INBOUND_PATH,
} from '../../src/domain/ecosystem';
import { signOne } from '../../src/domain/signing';
import { verify } from '../../sdk/typescript/index';
import { createWorld, signUp, type World } from '../helpers/app';

let world: World;
let ana: Awaited<ReturnType<typeof signUp>>;

beforeEach(async () => {
  world = await createWorld();
  ana = await signUp(world);
});

afterEach(async () => {
  await world.close();
});

const publishEvent = (key: string, body: unknown) =>
  world.request('POST', '/v1/events', body, { authorization: `Bearer ${key}` });

const newKey = async (user = ana) =>
  (await user.call<{ key: string }>('POST', '/api/keys', { name: 'eco-server' })).body.key;

function validEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    id: 'evt_lead_01',
    type: 'lead.ganho',
    version: 1,
    occurred_at: '2026-12-10T12:00:00Z',
    source: 'tovena',
    environment: 'production',
    tenant_ref: 'tenant_acme',
    idempotency_key: 'idem_lead_01',
    data: { lead_id: 'lead_123', value_cents: 45000 },
    ...overrides,
  };
}

describe('ecosystem v1 envelope publishing & delivery', () => {
  it('delivers catalog event lead.ganho with full envelope body and valid Standard Webhooks signature', async () => {
    const key = await newKey();
    const dest = await ana.destination(['lead.ganho'], 'https://edrin.example.com/api/ecossistema/eventos');
    const envelope = validEnvelope({
      correlation_id: 'corr_99',
      causation_id: 'cause_88',
      links: { status_callback: 'https://tovena.example.com/callbacks/status' },
    });

    const res = await publishEvent(key, envelope);
    expect(res.status).toBe(202);
    const queued = (await res.json()) as { messages: { id: string; duplicate: boolean }[] };
    expect(queued.messages).toHaveLength(1);
    expect(queued.messages[0]?.duplicate).toBe(false);

    await Promise.all(world.background);
    expect(world.received).toHaveLength(1);

    const sent = world.received[0]!;
    expect(sent.url).toBe('https://edrin.example.com/api/ecossistema/eventos');
    expect(JSON.parse(sent.body)).toEqual(envelope);

    const id = sent.headers['webhook-id'] ?? '';
    const timestamp = Number(sent.headers['webhook-timestamp']);
    const expectedSig = await signOne(dest.secret, id, timestamp, sent.body);
    expect(sent.headers['webhook-signature']).toBe(expectedSig);

    const verified = await verify(sent.body, sent.headers, dest.secret, { now: () => world.time });
    expect(verified).toEqual(envelope);
  });

  it('deduplicates replay with the same idempotency_key (and idempotencyKey alias) without resending', async () => {
    const key = await newKey();
    await ana.destination(['lead.ganho'], 'https://edrin.example.com/api/ecossistema/eventos');

    const firstRes = await publishEvent(key, validEnvelope({ idempotency_key: 'idem_same_1' }));
    expect(firstRes.status).toBe(202);
    const first = (await firstRes.json()) as { messages: { id: string; duplicate: boolean }[] };

    const replayPayload = validEnvelope({ id: 'evt_lead_02', idempotencyKey: 'idem_same_1' });
    delete (replayPayload as Record<string, unknown>).idempotency_key;
    const secondRes = await publishEvent(key, replayPayload);
    expect(secondRes.status).toBe(202);
    const second = (await secondRes.json()) as { messages: { id: string; duplicate: boolean }[] };

    await Promise.all(world.background);
    expect(first.messages[0]?.duplicate).toBe(false);
    expect(second.messages[0]).toEqual({ id: first.messages[0]?.id, duplicate: true });
    expect(world.received).toHaveLength(1);
  });

  it('rejects invalid or incomplete catalog envelopes with 400 envelope_invalid + fields and enqueues nothing', async () => {
    const key = await newKey();
    await ana.destination(['lead.ganho'], 'https://edrin.example.com/api/ecossistema/eventos');

    const bad = validEnvelope({
      version: 2,
      occurred_at: 'nao-e-data',
      environment: 'staging',
      source: 'Fonte Inválida',
      links: { status_callback: 'not-a-url' },
    });
    delete (bad as Record<string, unknown>).tenant_ref;

    const res = await publishEvent(key, bad);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; fields: Record<string, string> };
    expect(body.error).toBe('envelope_invalid');
    expect(body.fields).toMatchObject({
      version: 'version_unsupported',
      occurred_at: 'occurred_at_invalid',
      environment: 'environment_invalid',
      source: 'source_invalid',
      tenant_ref: 'required',
      'links.status_callback': 'url_invalid',
    });

    await Promise.all(world.background);
    expect(world.received).toHaveLength(0);
    const tt = await ana.call<{ messages: unknown[] }>('GET', '/api/timetable');
    expect(tt.body.messages).toHaveLength(0);
  });

  it('keeps legacy generic events outside the catalog compatible, while validating envelope fields if sent', async () => {
    const key = await newKey();
    const dest = await ana.destination(['custom.updated'], 'https://legacy.example.com/hooks');

    const res = await publishEvent(key, {
      type: 'custom.updated',
      data: { item: 'x1' },
      idempotencyKey: 'leg_1',
    });
    expect(res.status).toBe(202);
    await Promise.all(world.background);

    expect(world.received).toHaveLength(1);
    const sent = world.received[0]!;
    const parsed = JSON.parse(sent.body) as Record<string, unknown>;
    expect(parsed).toMatchObject({ type: 'custom.updated', data: { item: 'x1' } });
    expect(typeof parsed.timestamp).toBe('string');
    expect(parsed.version).toBeUndefined();
    await expect(verify(sent.body, sent.headers, dest.secret, { now: () => world.time })).resolves.toMatchObject({
      type: 'custom.updated',
    });

    const badEnvelopeOnGeneric = await publishEvent(key, {
      type: 'custom.updated',
      data: { item: 'x2' },
      version: 2,
      occurred_at: 'lixo',
    });
    expect(badEnvelopeOnGeneric.status).toBe(400);
    const badBody = (await badEnvelopeOnGeneric.json()) as { error: string; fields: Record<string, string> };
    expect(badBody.error).toBe('envelope_invalid');
    expect(badBody.fields).toMatchObject({
      version: 'version_unsupported',
      occurred_at: 'occurred_at_invalid',
    });
  });

  it('enforces strict workspace isolation for destinations, deliveries and API keys', async () => {
    const eve = await signUp(world, 'eve@other.test');
    const anaKey = await newKey(ana);
    const eveKey = await newKey(eve);

    await ana.destination(['lead.ganho'], 'https://ana.example.com/api/ecossistema/eventos');
    await eve.destination(['lead.ganho'], 'https://eve.example.com/api/ecossistema/eventos');

    const res = await publishEvent(anaKey, validEnvelope({ idempotency_key: 'iso_1' }));
    expect(res.status).toBe(202);
    await Promise.all(world.background);

    expect(world.received).toHaveLength(1);
    expect(world.received[0]?.url).toBe('https://ana.example.com/api/ecossistema/eventos');

    const eveTimetable = await eve.call<{ messages: unknown[] }>('GET', '/api/timetable');
    expect(eveTimetable.body.messages).toHaveLength(0);

    const eveDests = await eve.call<{ destinations: { url: string }[] }>('GET', '/api/destinations');
    expect(eveDests.body.destinations.map((d) => d.url)).toEqual(['https://eve.example.com/api/ecossistema/eventos']);

    const evePublish = await publishEvent(eveKey, validEnvelope({ idempotency_key: 'iso_2' }));
    expect(evePublish.status).toBe(202);
    await Promise.all(world.background);
    expect(world.received).toHaveLength(2);
    expect(world.received[1]?.url).toBe('https://eve.example.com/api/ecossistema/eventos');

    const anaTimetable = await ana.call<{ messages: { id: string }[] }>('GET', '/api/timetable');
    expect(anaTimetable.body.messages).toHaveLength(1);
  });
});

describe('ecosystem destination templates', () => {
  it('creates a Tovena destination from template with default name, events, one-time secret and delivers lead.criado', async () => {
    const key = await newKey();
    const created = await ana.call<{ id: string; secret: string }>('POST', '/api/destinations', {
      template: 'tovena',
      url: `https://tovena.example.com${ECOSYSTEM_INBOUND_PATH}`,
    });
    expect(created.status).toBe(201);
    expect(created.body.secret).toMatch(/^whsec_/);

    const list = await ana.call<{
      destinations: { id: string; name: string; url: string; types: string[]; secretTail: string }[];
    }>('GET', '/api/destinations');
    const tovena = list.body.destinations.find((d) => d.id === created.body.id);
    expect(tovena).toMatchObject({
      name: 'Tovena',
      url: `https://tovena.example.com${ECOSYSTEM_INBOUND_PATH}`,
      types: [...DESTINATION_TEMPLATES.tovena.events],
      secretTail: created.body.secret.slice(-4),
    });
    expect(JSON.stringify(list.body)).not.toContain(created.body.secret);

    const envelope = validEnvelope({
      id: 'evt_lead_criado_1',
      type: 'lead.criado',
      idempotency_key: 'lead_criado_1',
      data: { lead_id: 'lead_abc' },
    });
    const pub = await publishEvent(key, envelope);
    expect(pub.status).toBe(202);
    await Promise.all(world.background);

    expect(world.received).toHaveLength(1);
    expect(world.received[0]?.url).toBe(`https://tovena.example.com${ECOSYSTEM_INBOUND_PATH}`);
    expect(JSON.parse(world.received[0]?.body ?? '')).toEqual(envelope);
    await expect(
      verify(world.received[0]?.body ?? '', world.received[0]?.headers ?? {}, created.body.secret, {
        now: () => world.time,
      }),
    ).resolves.toEqual(envelope);
  });

  it('rejects unknown template id with 400', async () => {
    const bad = await ana.call<{ error: string; fields: Record<string, string> }>('POST', '/api/destinations', {
      template: 'desconhecido',
      url: 'https://app.example.com/api/ecossistema/eventos',
    });
    expect(bad.status).toBe(400);
    expect(bad.body.fields.template).toBe('template_invalid');
  });
});

describe('ecosystem dead-letter and manual redelivery', () => {
  it('marks 410 failures as failed (dead-letter) and delivers on manual redelivery with the same webhook-id', async () => {
    const key = await newKey();
    const dest = await ana.destination(['proposta.aceita'], 'https://ostiva.example.com/api/ecossistema/eventos');
    world.answers = [410, 200];

    const envelope = validEnvelope({
      id: 'evt_prop_1',
      type: 'proposta.aceita',
      source: 'edrin',
      idempotency_key: 'prop_1',
      data: { proposta_id: 'p_1' },
    });
    const pub = await publishEvent(key, envelope);
    expect(pub.status).toBe(202);
    const { messages } = (await pub.json()) as { messages: { id: string }[] };
    const messageId = messages[0]!.id;
    await Promise.all(world.background);

    const tt = await ana.call<{ messages: { id: string; status: string; type: string }[] }>('GET', '/api/timetable');
    expect(tt.body.messages.find((m) => m.id === messageId)).toMatchObject({
      status: 'failed',
      type: 'proposta.aceita',
    });

    const redeliver = await ana.call<{ code: number }>('POST', `/api/deliveries/${messageId}/redeliver`, {});
    expect(redeliver.status).toBe(200);
    expect(redeliver.body.code).toBe(200);

    const detail = await ana.call<{ status: string; attempts: { code: number }[] }>(
      'GET',
      `/api/deliveries/${messageId}`,
    );
    expect(detail.body.status).toBe('delivered');
    expect(detail.body.attempts.map((a) => a.code)).toEqual([410, 200]);

    expect(world.received).toHaveLength(2);
    expect(world.received[0]?.headers['webhook-id']).toBe(messageId);
    expect(world.received[1]?.headers['webhook-id']).toBe(messageId);
    expect(JSON.parse(world.received[1]?.body ?? '')).toEqual(envelope);
    await expect(
      verify(world.received[1]?.body ?? '', world.received[1]?.headers ?? {}, dest.secret, {
        now: () => world.time,
      }),
    ).resolves.toEqual(envelope);
  });
});

describe('GET /.well-known/ecossistema.json', () => {
  it('returns the public ecosystem contract without a session', async () => {
    const res = await world.request('GET', '/.well-known/ecossistema.json');
    expect(res.status).toBe(200);
    const contract = (await res.json()) as {
      name: string;
      role: string;
      contract_version: number;
      catalog: string[];
      consumes: string[];
      emits: string[];
      endpoints: {
        publish: string;
        destinations: string;
        module: { deliveries: string; delivery: string; redeliver: string; cancel: string };
      };
      scopes: { publish: string[]; module: string[] };
      signature: { standard: string; algorithm: string; headers: string[] };
      templates: { id: string; name: string; events: string[]; inbound_path: string }[];
    };

    expect(contract.name).toBe('nuncia');
    expect(contract.role).toBe('event_bus');
    expect(contract.contract_version).toBe(1);
    expect(contract.catalog).toEqual([...ECOSYSTEM_EVENTS]);
    expect(contract.catalog).toHaveLength(18);
    expect(contract.consumes).toEqual([...ECOSYSTEM_EVENTS]);
    expect(contract.emits).toEqual([...ECOSYSTEM_EMITS]);
    expect(contract.endpoints).toEqual({
      publish: '/v1/events',
      destinations: '/api/destinations',
      module: {
        deliveries: '/v1/module/deliveries',
        delivery: '/v1/module/deliveries/:id',
        redeliver: '/v1/module/deliveries/:id/redeliver',
        cancel: '/v1/module/deliveries/:id/cancel',
      },
    });
    expect(contract.scopes).toEqual({
      publish: ['POST /v1/events', 'POST /v1/whatsapp/messages'],
      module: [
        'GET /v1/module/deliveries',
        'GET /v1/module/deliveries/:id',
        'POST /v1/module/deliveries/:id/redeliver',
        'POST /v1/module/deliveries/:id/cancel',
      ],
    });
    expect(contract.signature).toEqual({
      standard: 'Standard Webhooks',
      algorithm: 'HMAC-SHA256',
      headers: ['webhook-id', 'webhook-timestamp', 'webhook-signature'],
    });
    expect(contract.templates.map((t) => t.id)).toEqual(['ostiva', 'tovena', 'edrin', 'nulva']);
    for (const tpl of contract.templates) {
      expect(tpl.inbound_path).toBe(ECOSYSTEM_INBOUND_PATH);
    }
  });
});

describe('module API and scoped API keys', () => {
  const newScopedKey = async (user: typeof ana, name: string, scope?: 'publish' | 'module') =>
    (await user.call<{ key: string; scope: string }>('POST', '/api/keys', scope ? { name, scope } : { name })).body;

  it('creates scoped keys, lists/inspects ecosystem deliveries, cancels retry and redelivers via module API', async () => {
    const legacyDefault = await newScopedKey(ana, 'legacy-pub');
    const mod = await newScopedKey(ana, 'ostiva-shell', 'module');

    expect(legacyDefault.scope).toBe('publish');
    expect(mod.scope).toBe('module');

    const listedKeys = await ana.call<{ name: string; scope: string }[]>('GET', '/api/keys');
    expect(listedKeys.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'legacy-pub', scope: 'publish' }),
        expect.objectContaining({ name: 'ostiva-shell', scope: 'module' }),
      ]),
    );

    const dest = await ana.destination(
      ['lead.ganho', 'custom.ping'],
      'https://edrin.example.com/api/ecossistema/eventos',
    );
    world.answers = [500, 200, 200];

    const envelope = validEnvelope({ id: 'evt_mod_1', idempotency_key: 'idem_mod_1' });
    const pub = await publishEvent(legacyDefault.key, envelope);
    expect(pub.status).toBe(202);
    const { messages } = (await pub.json()) as { messages: { id: string }[] };
    const messageId = messages[0]!.id;

    // Also publish a non-ecosystem generic event to verify module API only lists ecosystem deliveries.
    const genericPub = await publishEvent(legacyDefault.key, {
      type: 'custom.ping',
      data: { ok: true },
      idempotencyKey: 'gen_1',
    });
    expect(genericPub.status).toBe(202);
    const genericId = ((await genericPub.json()) as { messages: { id: string }[] }).messages[0]!.id;
    await Promise.all(world.background);

    // List via module API sees the ecosystem delivery, not the generic one.
    const listRes = await world.request('GET', '/v1/module/deliveries?status=retrying&type=lead.ganho', undefined, {
      authorization: `Bearer ${mod.key}`,
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      deliveries: {
        id: string;
        type: string;
        status: string;
        destinationId: string;
        destinationName: string;
        createdAt: number;
        nextAt: number | null;
        attempts: { at: number; code: number; ms: number }[];
      }[];
    };
    expect(listBody.deliveries).toHaveLength(1);
    expect(listBody.deliveries[0]).toMatchObject({
      id: messageId,
      type: 'lead.ganho',
      status: 'retrying',
      destinationId: dest.id,
      destinationName: 'Orders',
    });
    expect(listBody.deliveries[0]?.nextAt).toBeTypeOf('number');
    expect(listBody.deliveries[0]?.attempts.map((a) => a.code)).toEqual([500]);

    // Invalid query filters return 400.
    const badFilter = await world.request('GET', '/v1/module/deliveries?status=nope&type=custom.ping', undefined, {
      authorization: `Bearer ${mod.key}`,
    });
    expect(badFilter.status).toBe(400);

    // Non-ecosystem message is not exposed on module detail.
    const genericDetail = await world.request('GET', `/v1/module/deliveries/${genericId}`, undefined, {
      authorization: `Bearer ${mod.key}`,
    });
    expect(genericDetail.status).toBe(404);

    // Detail confirms envelope, destination and attempt signature/response.
    const detailRes = await world.request('GET', `/v1/module/deliveries/${messageId}`, undefined, {
      authorization: `Bearer ${mod.key}`,
    });
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as {
      id: string;
      status: string;
      envelope: Record<string, unknown>;
      destination: { id: string; name: string };
      attempts: { code: number; signature: string; responseBody: string }[];
    };
    expect(detail.id).toBe(messageId);
    expect(detail.status).toBe('retrying');
    expect(detail.envelope).toEqual(envelope);
    expect(detail.destination).toMatchObject({ id: dest.id, name: 'Orders' });
    expect(detail.attempts).toHaveLength(1);
    expect(detail.attempts[0]?.code).toBe(500);
    expect(detail.attempts[0]?.signature).toMatch(/^v1,/);

    // Cancel scheduled retry via module API.
    const cancelRes = await world.request(
      'POST',
      `/v1/module/deliveries/${messageId}/cancel`,
      {},
      {
        authorization: `Bearer ${mod.key}`,
      },
    );
    expect(cancelRes.status).toBe(200);
    expect(await cancelRes.json()).toEqual({ ok: true });

    // Cancelling again when not scheduled returns 409.
    const cancelAgain = await world.request(
      'POST',
      `/v1/module/deliveries/${messageId}/cancel`,
      {},
      {
        authorization: `Bearer ${mod.key}`,
      },
    );
    expect(cancelAgain.status).toBe(409);
    expect(await cancelAgain.json()).toMatchObject({ error: 'not_scheduled' });

    // Manual redelivery via module API delivers successfully.
    const redeliverRes = await world.request(
      'POST',
      `/v1/module/deliveries/${messageId}/redeliver`,
      {},
      {
        authorization: `Bearer ${mod.key}`,
      },
    );
    expect(redeliverRes.status).toBe(200);
    expect(await redeliverRes.json()).toEqual({ id: messageId, code: 200 });

    const afterDetail = await world.request('GET', `/v1/module/deliveries/${messageId}`, undefined, {
      authorization: `Bearer ${mod.key}`,
    });
    expect(((await afterDetail.json()) as { status: string }).status).toBe('delivered');

    // Audit log records honest module actor for cancel and redeliver.
    const audit = await ana.call<{ actor: string; action: string; subject: string }[]>('GET', '/api/audit');
    expect(audit.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ actor: 'module:ostiva-shell', action: 'retry_cancelled', subject: messageId }),
        expect.objectContaining({ actor: 'module:ostiva-shell', action: 'redelivered', subject: messageId }),
      ]),
    );
  });

  it('enforces key scopes (403 scope_forbidden) and invalid keys (401 bad_api_key)', async () => {
    const pubKey = (await newScopedKey(ana, 'pub-only', 'publish')).key;
    const modKey = (await newScopedKey(ana, 'mod-only', 'module')).key;

    // Publish key cannot access module endpoints.
    for (const [method, path] of [
      ['GET', '/v1/module/deliveries'],
      ['GET', '/v1/module/deliveries/msg_1'],
      ['POST', '/v1/module/deliveries/msg_1/redeliver'],
      ['POST', '/v1/module/deliveries/msg_1/cancel'],
    ] as const) {
      const res = await world.request(method, path, method === 'POST' ? {} : undefined, {
        authorization: `Bearer ${pubKey}`,
      });
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: 'scope_forbidden' });
    }

    // Module key cannot publish events or send WhatsApp messages.
    const pubRes = await publishEvent(modKey, validEnvelope());
    expect(pubRes.status).toBe(403);
    expect(await pubRes.json()).toMatchObject({ error: 'scope_forbidden' });

    const waRes = await world.request(
      'POST',
      '/v1/whatsapp/messages',
      { to: '5511999999999', text: 'oi' },
      { authorization: `Bearer ${modKey}` },
    );
    expect(waRes.status).toBe(403);
    expect(await waRes.json()).toMatchObject({ error: 'scope_forbidden' });

    // Invalid key still returns 401.
    const badRes = await world.request('GET', '/v1/module/deliveries', undefined, {
      authorization: 'Bearer mk_invalid',
    });
    expect(badRes.status).toBe(401);
    expect(await badRes.json()).toMatchObject({ error: 'bad_api_key' });
  });

  it('isolates module API deliveries strictly by workspace', async () => {
    const eve = await signUp(world, 'eve@other.test');
    const anaPub = (await newScopedKey(ana, 'ana-pub', 'publish')).key;
    const eveMod = (await newScopedKey(eve, 'eve-mod', 'module')).key;

    await ana.destination(['lead.ganho'], 'https://ana.example.com/api/ecossistema/eventos');
    const pub = await publishEvent(anaPub, validEnvelope({ id: 'evt_iso_mod', idempotency_key: 'iso_mod_1' }));
    const messageId = ((await pub.json()) as { messages: { id: string }[] }).messages[0]!.id;
    await Promise.all(world.background);

    const eveList = await world.request('GET', '/v1/module/deliveries', undefined, {
      authorization: `Bearer ${eveMod}`,
    });
    expect(eveList.status).toBe(200);
    expect(await eveList.json()).toEqual({ deliveries: [] });

    for (const [method, path] of [
      ['GET', `/v1/module/deliveries/${messageId}`],
      ['POST', `/v1/module/deliveries/${messageId}/redeliver`],
      ['POST', `/v1/module/deliveries/${messageId}/cancel`],
    ] as const) {
      const res = await world.request(method, path, method === 'POST' ? {} : undefined, {
        authorization: `Bearer ${eveMod}`,
      });
      expect(res.status).toBe(404);
    }
  });
});
