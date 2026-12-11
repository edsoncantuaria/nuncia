/** Inbound provider requests: signature first, then the payload becomes events. */
import type { Connector } from '../domain/connectors';
import { validMercadoPago, validMeta, validStandard, validStripe } from '../domain/provider-signatures';
import type { Services } from '../env';
import { AppError } from '../lib/errors';
import { required } from '../providers/call';
import { getPayment } from '../providers/mercado-pago';
import { retrieveSession } from '../providers/stripe';
import type { Event } from './publish';

export interface InboundRequest {
  raw: string;
  header: (name: string) => string;
  query: (name: string) => string;
}

type Verify = (services: Services, request: InboundRequest) => Promise<boolean>;

const standard: Verify = (services, { raw, header }) =>
  validStandard(
    { id: header('webhook-id'), timestamp: header('webhook-timestamp'), signature: header('webhook-signature') },
    raw,
    required(services.env.INBOUND_SIGNING_SECRET, 'INBOUND_SIGNING_SECRET'),
    services.now(),
  );

const VERIFY: Record<string, Verify> = {
  stripe: (services, { raw, header }) =>
    validStripe(
      header('stripe-signature'),
      raw,
      required(services.env.STRIPE_CONNECTOR_WEBHOOK_SECRET, 'STRIPE_CONNECTOR_WEBHOOK_SECRET'),
      services.now(),
    ),
  'mercado-pago': (services, { header, query }) =>
    validMercadoPago(
      { signature: header('x-signature'), requestId: header('x-request-id'), dataId: query('data.id') },
      required(services.env.MERCADO_PAGO_WEBHOOK_SECRET, 'MERCADO_PAGO_WEBHOOK_SECRET'),
    ),
  whatsapp: (services, { raw, header }) =>
    validMeta(header('x-hub-signature-256'), raw, required(services.env.WHATSAPP_APP_SECRET, 'WHATSAPP_APP_SECRET')),
  pix: standard,
  email: standard,
};

export async function verifyInbound(services: Services, connector: Connector, request: InboundRequest) {
  const verify = VERIFY[connector.id];
  if (!verify || !(await verify(services, request))) throw new AppError('bad_signature', 401);
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === 'object' ? (value as Json) : {});
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.map(object) : []);

const MP_STATUSES = ['approved', 'rejected', 'refunded', 'cancelled'];

/** Mercado Pago only sends an id, so the payment itself is read from the API. */
async function mercadoPago(services: Services, payload: Json): Promise<Event[] | null> {
  const id = String(object(payload.data).id ?? '');
  if (!id || typeof payload.type !== 'string') return null;
  if (payload.type !== 'payment') return [];
  const payment = await getPayment(services, id);
  if (!MP_STATUSES.includes(payment.status)) return [];
  const data = {
    payment_id: id,
    status: payment.status,
    amount: Math.round(payment.transaction_amount * 100),
    currency: payment.currency_id,
    reference: payment.external_reference ?? null,
  };
  return [{ type: `payment.${payment.status}`, data, idempotencyKey: `mp:${id}:${payment.status}` }];
}

const STRIPE_PAID = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'];

async function stripe(services: Services, payload: Json): Promise<Event[] | null> {
  const type = payload.type;
  if (typeof type !== 'string') return null;
  if (!STRIPE_PAID.includes(type)) return [];
  const id = object(object(payload.data).object).id;
  if (typeof id !== 'string') return null;
  const session = await retrieveSession(services, id);
  if (session.payment_status !== 'paid') return [];
  const data = { payment_id: id, amount: session.amount_total, currency: session.currency, source_type: type };
  return [{ type: 'payment.approved', data, idempotencyKey: `stripe:${id}` }];
}

const WHATSAPP_STATUSES = ['sent', 'delivered', 'read', 'failed'];

function whatsappStatus(status: Json): Event[] {
  const name = String(status.status);
  if (!WHATSAPP_STATUSES.includes(name)) return [];
  const data = { id: status.id, status: name, recipient: status.recipient_id ?? null };
  return [{ type: `message.${name}`, data, idempotencyKey: `wa:${String(status.id)}:${name}` }];
}

const whatsappMessage = (message: Json): Event => ({
  type: 'message.received',
  data: { id: message.id, from: message.from, kind: message.type, text: object(message.text).body ?? null },
  idempotencyKey: `wa:${String(message.id)}:received`,
});

function whatsapp(payload: Json): Event[] | null {
  if (!Array.isArray(payload.entry)) return null;
  const values = list(payload.entry).flatMap((entry) => list(entry.changes).map((change) => object(change.value)));
  return values.flatMap((value) => [
    ...list(value.statuses).flatMap(whatsappStatus),
    ...list(value.messages).map(whatsappMessage),
  ]);
}

/** `null`: the payload is not what this connector reads. `[]`: genuine, but nothing to publish. */
export async function inboundEvents(
  services: Services,
  connector: Connector,
  payload: unknown,
): Promise<Event[] | null> {
  if (connector.id === 'mercado-pago') return mercadoPago(services, object(payload));
  if (connector.id === 'stripe') return stripe(services, object(payload));
  if (connector.id === 'whatsapp') return whatsapp(object(payload));
  const data = connector.read(payload);
  return data ? [{ type: connector.event, data }] : null;
}
