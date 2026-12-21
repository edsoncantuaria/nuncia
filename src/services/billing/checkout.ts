/** Opens (or resumes) the order of a plan and starts one card checkout for part or all of it. */
import { and, desc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import { billingOrders, billingPayments } from '../../db/schema';
import { LIMITS, RANK, validPart, type PaidPlanId, type Resource } from '../../domain/plans';
import type { checkoutInput } from '../../domain/validation';
import type { Services, SessionUser } from '../../env';
import { newId } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { createPreference } from '../../providers/mercado-pago';
import { createSession, type CheckoutRequest } from '../../providers/stripe';
import { billingConfig, type Provider } from './config';
import { currentPlan, usage } from './limits';

async function openOrder(services: Services, workspaceId: string, plan: PaidPlanId, price: number, currency: string) {
  const found = await services.db
    .select()
    .from(billingOrders)
    .where(
      and(
        eq(billingOrders.workspaceId, workspaceId),
        eq(billingOrders.plan, plan),
        eq(billingOrders.status, 'open'),
        eq(billingOrders.currency, currency),
      ),
    )
    .get();
  if (found) {
    // A new price applies only while nothing was paid on the order.
    if (found.paidCents > 0 || found.totalCents === price) return found;
    await services.db.update(billingOrders).set({ totalCents: price }).where(eq(billingOrders.id, found.id));
    return { ...found, totalCents: price };
  }
  const order = { id: newId('ord'), workspaceId, plan, totalCents: price, currency, createdAt: services.now() };
  await services.db.insert(billingOrders).values(order);
  return { ...order, paidCents: 0, status: 'open' as const, paidAt: null };
}

async function providerCheckout(services: Services, provider: Provider, request: CheckoutRequest) {
  if (provider === 'stripe') {
    const session = await createSession(services, request);
    if (!session.url) throw new AppError('provider_error', 502);
    return { ref: session.id, url: session.url };
  }
  const preference = await createPreference(services, request);
  return { ref: preference.id, url: preference.init_point };
}

export async function startCheckout(services: Services, user: SessionUser, input: z.infer<typeof checkoutInput>) {
  const config = billingConfig(services.env);
  const price = config.prices[input.plan];
  if (!config.enabled || !price || !config.providers.includes(input.provider)) {
    throw new AppError('billing_unavailable', 503);
  }
  const { plan } = await currentPlan(services, user.workspaceId);
  if (RANK[plan] > RANK[input.plan]) throw new AppError('plan_active_higher', 409);
  const order = await openOrder(services, user.workspaceId, input.plan, price, config.currency);
  const remaining = order.totalCents - order.paidCents;
  const amount = input.amountCents ?? remaining;
  if (!validPart(amount, remaining, config.minPartCents)) {
    throw new AppError('invalid', 400, { amount: 'amount_invalid' });
  }
  const paymentId = newId('pay');
  const checkout = await providerCheckout(services, input.provider, {
    paymentId,
    title: `Nuncia ${input.plan} · 12 months`,
    amountCents: amount,
    currency: order.currency,
    installments: input.installments,
    email: user.email,
    successUrl: `${services.env.APP_URL}/account?billing=returned`,
    cancelUrl: `${services.env.APP_URL}/account`,
  });
  await services.db.insert(billingPayments).values({
    id: paymentId,
    orderId: order.id,
    provider: input.provider,
    providerRef: checkout.ref,
    amountCents: amount,
    installments: input.installments,
    createdAt: services.now(),
  });
  return { url: checkout.url };
}

const RESOURCES: Resource[] = ['destinations', 'members', 'apiKeys', 'events'];

export async function billingSummary(services: Services, workspaceId: string) {
  const config = billingConfig(services.env);
  const current = await currentPlan(services, workspaceId);
  const used = await Promise.all(RESOURCES.map(async (r) => [r, await usage(services, workspaceId, r)] as const));
  const orders = await services.db
    .select()
    .from(billingOrders)
    .where(eq(billingOrders.workspaceId, workspaceId))
    .orderBy(desc(billingOrders.createdAt))
    .limit(20);
  return {
    enabled: config.enabled,
    currency: config.currency,
    minPartCents: config.minPartCents,
    providers: config.providers,
    plan: current.plan,
    until: current.until,
    limits: LIMITS[current.plan],
    usage: Object.fromEntries(used),
    plans: Object.entries(config.prices).map(([id, priceCents]) => ({
      id: id as PaidPlanId,
      priceCents,
      limits: LIMITS[id as PaidPlanId],
    })),
    orders: orders.map(({ id, plan, totalCents, paidCents, currency, status, createdAt }) => ({
      id,
      plan,
      totalCents,
      paidCents,
      currency,
      status,
      createdAt,
    })),
  };
}
