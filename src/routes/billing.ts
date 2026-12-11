import { Hono } from 'hono';
import { checkoutInput } from '../domain/validation';
import type { AppBindings } from '../env';
import { record } from '../services/audit';
import { billingSummary, startCheckout } from '../services/billing/checkout';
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
  });
