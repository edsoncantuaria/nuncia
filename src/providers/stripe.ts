/** Stripe Checkout over the REST API (form encoded). */
import type { Services } from '../env';
import { providerCall, required } from './call';

const API = 'https://api.stripe.com/v1';

export interface StripeSession {
  id: string;
  url?: string | null;
  payment_status?: string;
  amount_total?: number | null;
  currency?: string | null;
  payment_intent?: string | null;
  metadata?: Record<string, string> | null;
}

const auth = (services: Services) => ({
  authorization: `Bearer ${required(services.env.STRIPE_SECRET_KEY, 'STRIPE_SECRET_KEY')}`,
});

export const retrieveSession = (services: Services, id: string) =>
  providerCall<StripeSession>(services, 'stripe', `${API}/checkout/sessions/${encodeURIComponent(id)}`, {
    headers: auth(services),
  });

export interface CheckoutRequest {
  paymentId: string;
  title: string;
  amountCents: number;
  currency: string;
  installments: number;
  email: string;
  successUrl: string;
  cancelUrl: string;
}

export function createSession(services: Services, request: CheckoutRequest) {
  const form = new URLSearchParams({
    mode: 'payment',
    success_url: request.successUrl,
    cancel_url: request.cancelUrl,
    customer_email: request.email,
    client_reference_id: request.paymentId,
    'metadata[payment_id]': request.paymentId,
    'payment_intent_data[metadata][payment_id]': request.paymentId,
    'payment_method_types[0]': 'card',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': request.currency,
    'line_items[0][price_data][unit_amount]': String(request.amountCents),
    'line_items[0][price_data][product_data][name]': request.title,
  });
  // Stripe offers the instalment plans of the card on its own page; the buyer picks the count there.
  if (request.installments > 1) form.set('payment_method_options[card][installments][enabled]', 'true');
  return providerCall<StripeSession>(services, 'stripe', `${API}/checkout/sessions`, {
    method: 'POST',
    headers: {
      ...auth(services),
      'content-type': 'application/x-www-form-urlencoded',
      'idempotency-key': request.paymentId,
    },
    body: form.toString(),
  });
}
