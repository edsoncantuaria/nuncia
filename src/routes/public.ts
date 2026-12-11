/** Endpoints that do not use a browser session: public pages, the publish API and inbound webhooks. */
import { Hono } from 'hono';
import { publishInput, quoteInput, whatsappInput } from '../domain/validation';
import type { AppBindings } from '../env';
import { requestQuote } from '../services/account';
import { keyOwner } from '../services/api-keys';
import { sendWhatsApp } from '../providers/whatsapp';
import { mercadoPagoBilling, stripeBilling } from '../services/billing/webhooks';
import { assertConnectorWorkspace, handshake, receive } from '../services/connectors';
import { deliver } from '../services/delivery';
import { readProof } from '../services/proofs';
import { publish } from '../services/publish';
import { limit } from '../services/rate-limit';
import { clientIp, inboundRequest, readBody, type Ctx } from './http';

const sendInBackground = (c: Ctx, ids: string[]) => {
  c.executionCtx.waitUntil(Promise.all(ids.slice(0, 10).map((id) => deliver(c.var.services, id))));
};

export const publicRoutes = new Hono<AppBindings>()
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
    const key = (c.req.header('authorization') ?? '').replace(/^Bearer /, '');
    const workspaceId = await keyOwner(c.var.services, key);
    await limit(c.var.services, 'publish', workspaceId);
    const queued = await publish(c.var.services, workspaceId, await readBody(c, publishInput));
    sendInBackground(
      c,
      queued.filter((q) => !q.duplicate).map((q) => q.id),
    );
    return c.json({ messages: queued }, 202);
  })
  .post('/v1/whatsapp/messages', async (c) => {
    const key = (c.req.header('authorization') ?? '').replace(/^Bearer /, '');
    const workspaceId = await keyOwner(c.var.services, key);
    assertConnectorWorkspace(c.var.services, workspaceId);
    await limit(c.var.services, 'send', workspaceId);
    const id = await sendWhatsApp(c.var.services, await readBody(c, whatsappInput));
    return c.json({ id }, 201);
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
