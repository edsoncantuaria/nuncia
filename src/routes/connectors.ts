import { Hono } from 'hono';
import { can } from '../domain/roles';
import type { AppBindings } from '../env';
import { record } from '../services/audit';
import { inboundToken, listConnectors, resetInboundToken, runSample } from '../services/connectors';
import { deliver } from '../services/delivery';
import { limit } from '../services/rate-limit';
import { allow, signedIn } from './http';

export const connectorRoutes = new Hono<AppBindings>()
  .use(signedIn)
  .get('/', async (c) => {
    const { workspaceId, role } = c.var.user;
    // The inbound address is a credential, so only the owner reads it.
    const token = can(role, 'manage') ? await inboundToken(c.var.services, workspaceId) : null;
    const inbound = token ? `${c.var.services.env.APP_URL}/in/{connector}/${token}` : null;
    return c.json({ inbound, workspaceId, connectors: await listConnectors(c.var.services, workspaceId) });
  })
  .post('/token', allow('manage'), async (c) => {
    await resetInboundToken(c.var.services, c.var.user.workspaceId);
    await record(c.var.services, c.var.user, 'inbound_reset');
    return c.json({ ok: true });
  })
  .post('/:id/run', allow('send'), async (c) => {
    await limit(c.var.services, 'send', c.var.user.workspaceId);
    const ids = await runSample(c.var.services, c.var.user.workspaceId, c.req.param('id'));
    await Promise.all(ids.slice(0, 5).map((id) => deliver(c.var.services, id)));
    return c.json({ deliveredTo: ids.length });
  });
