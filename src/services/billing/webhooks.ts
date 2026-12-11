/** Billing notifications: verified, matched to a payment of ours, then applied. */
import { validMercadoPago, validStripe } from '../../domain/provider-signatures';
import type { Services } from '../../env';
import { AppError } from '../../lib/errors';
import { getPayment } from '../../providers/mercado-pago';
import type { StripeSession } from '../../providers/stripe';
import type { InboundRequest } from '../inbound';
import { findPayment, markFailed, markPaid, markRefunded } from './settle';

function mismatch(paymentId: string): never {
  console.error(`billing payment ${paymentId}: amount or currency differs from the order`);
  throw new AppError('amount_mismatch', 409);
}

interface StripeEvent {
  type?: string;
  data?: { object?: StripeSession & { refunded?: boolean } };
}

async function applyStripe(services: Services, event: StripeEvent) {
  const object = event.data?.object;
  const id = object?.metadata?.payment_id;
  if (!object || !id) return;
  const found = await findPayment(services, id, 'stripe');
  if (!found) return;
  const { payment, order } = found;
  const type = event.type ?? '';
  if (type === 'charge.refunded' && object.refunded) return markRefunded(services, payment, order);
  if (type === 'checkout.session.expired' || type === 'checkout.session.async_payment_failed') {
    return markFailed(services, payment);
  }
  const completed = type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded';
  if (!completed || object.payment_status !== 'paid') return;
  if (object.amount_total !== payment.amountCents || object.currency !== order.currency) mismatch(id);
  await markPaid(services, payment, order, object.payment_intent ?? object.id);
}

export async function stripeBilling(services: Services, request: InboundRequest) {
  const secret = services.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new AppError('billing_unavailable', 503);
  const valid = await validStripe(request.header('stripe-signature'), request.raw, secret, services.now());
  if (!valid) throw new AppError('bad_signature', 401);
  await applyStripe(services, JSON.parse(request.raw) as StripeEvent);
}

async function applyMercadoPago(services: Services, id: string) {
  const remote = await getPayment(services, id);
  const found = await findPayment(services, remote.external_reference ?? '', 'mercado-pago');
  if (!found) return;
  const { payment, order } = found;
  if (remote.status === 'approved') {
    const enough = Math.round(remote.transaction_amount * 100) >= payment.amountCents;
    if (!enough || remote.currency_id.toLowerCase() !== order.currency) mismatch(payment.id);
    return markPaid(services, payment, order, id);
  }
  if (remote.status === 'refunded' || remote.status === 'charged_back') {
    if (payment.intentRef === id) await markRefunded(services, payment, order);
    return;
  }
  if (remote.status === 'rejected' || remote.status === 'cancelled') await markFailed(services, payment);
}

export async function mercadoPagoBilling(services: Services, request: InboundRequest) {
  const secret = services.env.MERCADO_PAGO_WEBHOOK_SECRET;
  if (!secret) throw new AppError('billing_unavailable', 503);
  const dataId = request.query('data.id');
  const signature = { signature: request.header('x-signature'), requestId: request.header('x-request-id'), dataId };
  if (!(await validMercadoPago(signature, secret))) throw new AppError('bad_signature', 401);
  if (request.query('type') === 'payment' && dataId) await applyMercadoPago(services, dataId);
}
