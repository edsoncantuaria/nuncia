/** Endpoints that do not use a browser session: public pages, the publish API, module API and inbound webhooks. */
import { Hono } from 'hono';
import { ecosystemContract, isEcosystemEvent, parsePublishEvent, type EcosystemEventType } from '../domain/ecosystem';
import { quoteInput, whatsappInput } from '../domain/validation';
import type { AppBindings } from '../env';
import { AppError } from '../lib/errors';
import { sendWhatsApp } from '../providers/whatsapp';
import { requestQuote } from '../services/account';
import { authenticateKey, keyOwner } from '../services/api-keys';
import { recordActor } from '../services/audit';
import { mercadoPagoBilling, stripeBilling } from '../services/billing/webhooks';
import { assertConnectorWorkspace, handshake, receive } from '../services/connectors';
import { deliver } from '../services/delivery';
import { readProof } from '../services/proofs';
import { publish } from '../services/publish';
import { limit } from '../services/rate-limit';
import { redeliverOne } from '../services/redeliver';
import { cancelRetry } from '../services/retry-control';
import {
  assertEcosystemMessage,
  listModuleDeliveries,
  MESSAGE_STATUSES,
  moduleDeliveryDetail,
  type MessageStatus,
} from '../services/timetable';
import { clientIp, inboundRequest, readBody, readJson, type Ctx } from './http';

const STATUS_SET = new Set<string>(MESSAGE_STATUSES);

const bearerKey = (c: Ctx) => (c.req.header('authorization') ?? '').replace(/^Bearer /, '');

const sendInBackground = (c: Ctx, ids: string[]) => {
  c.executionCtx.waitUntil(Promise.all(ids.slice(0, 10).map((id) => deliver(c.var.services, id))));
};

export const publicRoutes = new Hono<AppBindings>()
  .get('/.well-known/ecossistema.json', (c) => c.json(ecosystemContract()))
  .post('/api/quote', async (c) => {
    await limit(c.var.services, 'quote', clientIp(c));
    await requestQuote(c.var.services, await readBody(c, quoteInput));
    return c.json({ ok: true }, 201);
  })
  .get('/api/proof/:token', async (c) => {
    await limit(c.var.services, 'proof', clientIp(c));
    return c.json(await readProof(c.var.services, c.req.param('token')));
  })
  .post('/v1/events', async (c) => {
    const workspaceId = await keyOwner(c.var.services, bearerKey(c), 'publish');
    await limit(c.var.services, 'publish', workspaceId);
    const parsed = parsePublishEvent(await readJson(c));
    const event =
      parsed.kind === 'ecosystem'
        ? {
            type: parsed.envelope.type,
            data: parsed.envelope.data,
            idempotencyKey: parsed.envelope.idempotency_key,
            envelope: parsed.envelope,
          }
        : parsed.event;
    const queued = await publish(c.var.services, workspaceId, event);
    sendInBackground(
      c,
      queued.filter((q) => !q.duplicate).map((q) => q.id),
    );
    return c.json({ messages: queued }, 202);
  })
  .post('/v1/whatsapp/messages', async (c) => {
    const workspaceId = await keyOwner(c.var.services, bearerKey(c), 'publish');
    assertConnectorWorkspace(c.var.services, workspaceId);
    await limit(c.var.services, 'send', workspaceId);
    const id = await sendWhatsApp(c.var.services, await readBody(c, whatsappInput));
    return c.json({ id }, 201);
  })
  .get('/v1/module/deliveries', async (c) => {
    const auth = await authenticateKey(c.var.services, bearerKey(c), 'module');
    await limit(c.var.services, 'module', auth.workspaceId);
    const rawStatus = c.req.query('status');
    const rawType = c.req.query('type');
    const fields: Record<string, string> = {};
    let status: MessageStatus | undefined;
    let type: EcosystemEventType | undefined;
    if (rawStatus !== undefined && rawStatus !== '') {
      if (!STATUS_SET.has(rawStatus)) fields.status = 'status_invalid';
      else status = rawStatus as MessageStatus;
    }
    if (rawType !== undefined && rawType !== '') {
      if (!isEcosystemEvent(rawType)) fields.type = 'type_invalid';
      else type = rawType;
    }
    if (Object.keys(fields).length > 0) throw new AppError('invalid', 400, fields);
    const deliveries = await listModuleDeliveries(c.var.services, auth.workspaceId, { status, type });
    return c.json({ deliveries });
  })
  .get('/v1/module/deliveries/:id', async (c) => {
    const auth = await authenticateKey(c.var.services, bearerKey(c), 'module');
    await limit(c.var.services, 'module', auth.workspaceId);
    return c.json(await moduleDeliveryDetail(c.var.services, auth.workspaceId, c.req.param('id')));
  })
  .post('/v1/module/deliveries/:id/redeliver', async (c) => {
    const auth = await authenticateKey(c.var.services, bearerKey(c), 'module');
    await limit(c.var.services, 'send', auth.workspaceId);
    const id = c.req.param('id');
    await assertEcosystemMessage(c.var.services, auth.workspaceId, id);
    const code = await redeliverOne(c.var.services, auth.workspaceId, id);
    await recordActor(c.var.services, auth.workspaceId, `module:${auth.name}`, 'redelivered', id);
    return c.json({ id, code });
  })
  .post('/v1/module/deliveries/:id/cancel', async (c) => {
    const auth = await authenticateKey(c.var.services, bearerKey(c), 'module');
    await limit(c.var.services, 'module', auth.workspaceId);
    const id = c.req.param('id');
    await assertEcosystemMessage(c.var.services, auth.workspaceId, id);
    await cancelRetry(c.var.services, auth.workspaceId, id);
    await recordActor(c.var.services, auth.workspaceId, `module:${auth.name}`, 'retry_cancelled', id);
    return c.json({ ok: true });
  })
  .get('/in/whatsapp/:token', async (c) => {
    const token = c.req.param('token');
    await limit(c.var.services, 'inbound', token.slice(0, 16));
    return c.text(await handshake(c.var.services, token, (name) => c.req.query(name) ?? ''));
  })
  .post('/in/:connector/:token', async (c) => {
    const { connector, token } = c.req.param();
    await limit(c.var.services, 'inbound', token.slice(0, 16));
    const ids = await receive(c.var.services, connector, token, await inboundRequest(c));
    sendInBackground(c, ids);
    return c.json({ accepted: ids.length }, 202);
  })
  .post('/billing/webhooks/stripe', async (c) => {
    await stripeBilling(c.var.services, await inboundRequest(c));
    return c.json({ received: true });
  })
  .post('/billing/webhooks/mercado-pago', async (c) => {
    await mercadoPagoBilling(c.var.services, await inboundRequest(c));
    return c.json({ received: true });
  });
