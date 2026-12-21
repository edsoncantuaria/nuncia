import { Hono } from 'hono';
import { checkoutInput } from '../domain/validation';
import type { AppBindings } from '../env';
import { record } from '../services/audit';
import { billingSummary, startCheckout } from '../services/billing/checkout';
import { cancelOrder, receipt } from '../services/billing/orders';
import { limit } from '../services/rate-limit';
import { allow, readBody, signedIn } from './http';

export const billingRoutes = new Hono<AppBindings>()
  .use(signedIn)
  .get('/', allow('manage'), async (c) => c.json(await billingSummary(c.var.services, c.var.user.workspaceId)))
  .post('/checkout', allow('manage'), async (c) => {
    await limit(c.var.services, 'send', c.var.user.workspaceId);
    const input = await readBody(c, checkoutInput);
    const checkout = await startCheckout(c.var.services, c.var.user, input);
    await record(c.var.services, c.var.user, 'checkout_started', input.plan);
    return c.json(checkout, 201);
  })
  .get('/orders/:id/receipt', allow('manage'), async (c) =>
    c.json(await receipt(c.var.services, c.var.user.workspaceId, c.req.param('id'))),
  )
  .post('/orders/:id/cancel', allow('manage'), async (c) => {
    const id = c.req.param('id');
    await cancelOrder(c.var.services, c.var.user.workspaceId, id);
    await record(c.var.services, c.var.user, 'order_cancelled', id);
    return c.json({ ok: true });
  });
