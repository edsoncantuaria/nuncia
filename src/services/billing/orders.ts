/** What a person can do with an order after checkout: cancel it while nothing was paid, or read its receipt. */
import { and, eq, gt } from 'drizzle-orm';
import { billingOrders, billingPayments } from '../../db/schema';
import type { Services } from '../../env';
import { AppError } from '../../lib/errors';
import { DAY } from '../../lib/time';

async function ownOrder(services: Services, workspaceId: string, id: string) {
  const order = await services.db
    .select()
    .from(billingOrders)
    .where(and(eq(billingOrders.id, id), eq(billingOrders.workspaceId, workspaceId)))
    .get();
  if (!order) throw new AppError('not_found', 404);
  return order;
}

/** An order with money on it is settled with the provider (refund), never cancelled here. */
export async function cancelOrder(services: Services, workspaceId: string, id: string): Promise<void> {
  const order = await ownOrder(services, workspaceId, id);
  if (order.status !== 'open') throw new AppError('order_not_open', 409);
  if (order.paidCents > 0) throw new AppError('order_has_payments', 409);
  // A checkout opened in the last day may still be paid at the provider; wait for it to expire.
  const live = await services.db
    .select({ id: billingPayments.id })
    .from(billingPayments)
    .where(
      and(
        eq(billingPayments.orderId, id),
        eq(billingPayments.status, 'pending'),
        gt(billingPayments.createdAt, services.now() - DAY),
      ),
    )
    .get();
  if (live) throw new AppError('order_checkout_active', 409);
  await services.db.batch([
    services.db
      .update(billingPayments)
      .set({ status: 'failed' })
      .where(and(eq(billingPayments.orderId, id), eq(billingPayments.status, 'pending'))),
    services.db.update(billingOrders).set({ status: 'cancelled' }).where(eq(billingOrders.id, id)),
  ]);
}

export async function receipt(services: Services, workspaceId: string, id: string) {
  const order = await ownOrder(services, workspaceId, id);
  const payments = await services.db
    .select()
    .from(billingPayments)
    .where(and(eq(billingPayments.orderId, id), eq(billingPayments.status, 'paid')))
    .orderBy(billingPayments.paidAt);
  if (!payments.length) throw new AppError('no_receipt', 404);
  return {
    id: order.id,
    plan: order.plan,
    status: order.status,
    currency: order.currency,
    totalCents: order.totalCents,
    paidCents: order.paidCents,
    paidAt: order.paidAt,
    payments: payments.map((p) => ({
      provider: p.provider,
      amountCents: p.amountCents,
      installments: p.installments,
      paidAt: p.paidAt,
    })),
  };
}
