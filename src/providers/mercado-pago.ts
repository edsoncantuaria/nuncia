/** Mercado Pago Checkout Pro and payment lookup. */
import type { Services } from '../env';
import { providerCall, required } from './call';
import type { CheckoutRequest } from './stripe';

const API = 'https://api.mercadopago.com';

export interface MercadoPagoPayment {
  id: number | string;
  status: string;
  transaction_amount: number;
  currency_id: string;
  external_reference?: string | null;
}

const auth = (services: Services) => ({
  authorization: `Bearer ${required(services.env.MERCADO_PAGO_ACCESS_TOKEN, 'MERCADO_PAGO_ACCESS_TOKEN')}`,
});

export const getPayment = (services: Services, id: string) =>
  providerCall<MercadoPagoPayment>(services, 'mercado-pago', `${API}/v1/payments/${encodeURIComponent(id)}`, {
    headers: auth(services),
  });

export function createPreference(services: Services, request: CheckoutRequest) {
  const body = {
    items: [
      {
        title: request.title,
        quantity: 1,
        currency_id: request.currency.toUpperCase(),
        unit_price: request.amountCents / 100,
      },
    ],
    payer: { email: request.email },
    external_reference: request.paymentId,
    notification_url: `${services.env.APP_URL}/billing/webhooks/mercado-pago?source_news=webhooks`,
    back_urls: { success: request.successUrl, failure: request.cancelUrl, pending: request.successUrl },
    // Mercado Pago only accepts the automatic return to an https address.
    ...(request.successUrl.startsWith('https:') ? { auto_return: 'approved' } : {}),
    payment_methods: { installments: request.installments },
  };
  return providerCall<{ id: string; init_point: string }>(services, 'mercado-pago', `${API}/checkout/preferences`, {
    method: 'POST',
    headers: { ...auth(services), 'content-type': 'application/json', 'x-idempotency-key': request.paymentId },
    body: JSON.stringify(body),
  });
}
