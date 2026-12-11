/** Moves a payment to its final state and keeps the order and the plan consistent with it. */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { billingOrders, billingPayments, workspaces } from '../../db/schema';
import { PERIOD } from '../../domain/plans';
import type { Services } from '../../env';

export type Payment = typeof billingPayments.$inferSelect;
type Order = typeof billingOrders.$inferSelect;

export async function findPayment(services: Services, id: string, provider: Payment['provider']) {
  const row = await services.db
    .select({ payment: billingPayments, order: billingOrders })
    .from(billingPayments)
    .innerJoin(billingOrders, eq(billingOrders.id, billingPayments.orderId))
    .where(and(eq(billingPayments.id, id), eq(billingPayments.provider, provider)))
    .get();
  return row ?? null;
}

const sumPaid = (services: Services, order: Order) =>
  services.db
    .update(billingOrders)
    .set({
      paidCents: sql`(SELECT COALESCE(SUM(amount_cents), 0) FROM billing_payments WHERE order_id = ${order.id} AND status = 'paid')`,
    })
    .where(eq(billingOrders.id, order.id));

const orderIs = (order: Order, status: Order['status'], covered: boolean) =>
  sql`EXISTS (SELECT 1 FROM billing_orders WHERE id = ${order.id} AND status = ${status} AND ${
    covered ? sql`paid_cents >= total_cents` : sql`paid_cents < total_cents`
  })`;

/** One transaction: the plan starts exactly when the order becomes fully paid. */
export async function markPaid(services: Services, payment: Payment, order: Order, intentRef: string) {
  const now = services.now();
  await services.db
    .update(billingPayments)
    .set({ status: 'paid', paidAt: now, intentRef })
    .where(and(eq(billingPayments.id, payment.id), inArray(billingPayments.status, ['pending', 'failed'])));
  const renews = sql`CASE WHEN ${workspaces.plan} = ${order.plan} THEN MAX(COALESCE(${workspaces.planUntil}, 0), ${now}) ELSE ${now} END`;
  await services.db.batch([
    sumPaid(services, order),
    services.db
      .update(workspaces)
      .set({ plan: order.plan, planUntil: sql`${renews} + ${PERIOD}` })
      .where(and(eq(workspaces.id, order.workspaceId), orderIs(order, 'open', true))),
    services.db
      .update(billingOrders)
      .set({ status: 'paid', paidAt: now })
      .where(and(eq(billingOrders.id, order.id), orderIs(order, 'open', true))),
  ]);
}

/** A refund takes back the year the order bought and reopens it. */
export async function markRefunded(services: Services, payment: Payment, order: Order) {
  await services.db.update(billingPayments).set({ status: 'refunded' }).where(eq(billingPayments.id, payment.id));
  await services.db.batch([
    sumPaid(services, order),
    services.db
      .update(workspaces)
      .set({ planUntil: sql`${workspaces.planUntil} - ${PERIOD}` })
      .where(and(eq(workspaces.id, order.workspaceId), eq(workspaces.plan, order.plan), orderIs(order, 'paid', false))),
    services.db
      .update(billingOrders)
      .set({ status: 'open', paidAt: null })
      .where(and(eq(billingOrders.id, order.id), orderIs(order, 'paid', false))),
  ]);
}

export async function markFailed(services: Services, payment: Payment) {
  await services.db
    .update(billingPayments)
    .set({ status: 'failed' })
    .where(and(eq(billingPayments.id, payment.id), eq(billingPayments.status, 'pending')));
}
