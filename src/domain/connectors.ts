/**
 * Connector contracts: which part of a provider payload becomes which event. The samples follow
 * the shape each provider sends, with test identifiers.
 */
type Json = Record<string, unknown>;

export interface Connector {
  id: string;
  name: string;
  direction: 'in' | 'out';
  event: string;
  from: string;
  to: string;
  sample: Json;
  /** Header that carries the signature of an inbound request. */
  signature?: string;
  /** Returns the event data, or null when the payload does not match the contract. */
  read: (payload: unknown) => Json | null;
}

const at = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, key) => (node as Json | undefined)?.[key], value);

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Keeps the event only when every field was found in the payload. */
function complete(fields: Json): Json | null {
  return Object.values(fields).every((v) => v !== null) ? fields : null;
}

const cents = (value: unknown): number | null => {
  const amount = Number(text(value) ?? NaN);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
};

export const CONNECTORS: Connector[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    direction: 'in',
    event: 'message.delivered',
    from: 'entry.0.changes.0.value.statuses.0.status',
    to: 'data.status',
    signature: 'X-Hub-Signature-256',
    sample: {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { statuses: [{ id: 'wamid.TEST', status: 'delivered' }] } }] }],
    },
    read: (p) => {
      const status = at(p, 'entry.0.changes.0.value.statuses.0');
      return complete({ id: text(at(status, 'id')), status: text(at(status, 'status')) });
    },
  },
  {
    id: 'pix',
    name: 'Pix',
    direction: 'in',
    event: 'pix.received',
    from: 'pix.0.valor',
    to: 'data.amount',
    signature: 'webhook-signature',
    sample: { pix: [{ txid: 'pix_test_5531', valor: '87.50' }] },
    read: (p) => complete({ txid: text(at(p, 'pix.0.txid')), amount: cents(at(p, 'pix.0.valor')), currency: 'BRL' }),
  },
  {
    id: 'mercado-pago',
    name: 'Mercado Pago',
    direction: 'in',
    event: 'payment.approved',
    from: 'data.id',
    to: 'data.payment_id',
    signature: 'x-signature',
    sample: { action: 'payment.updated', type: 'payment', data: { id: '1000000001' } },
    read: (p) => complete({ payment_id: text(at(p, 'data.id')), action: text(at(p, 'action')) }),
  },
  {
    id: 'stripe',
    name: 'Stripe',
    direction: 'in',
    event: 'payment.approved',
    from: 'data.object.amount_total',
    to: 'data.amount',
    signature: 'Stripe-Signature',
    sample: {
      id: 'evt_test_1',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_test_1', amount_total: 24900, currency: 'brl', payment_status: 'paid' } },
    },
    read: (p) => complete({ source_type: text(at(p, 'type')), amount: count(at(p, 'data.object.amount_total')) }),
  },
  {
    id: 'google-sheets',
    name: 'Google Sheets',
    direction: 'out',
    event: 'row.appended',
    from: 'data.row',
    to: 'your Apps Script',
    sample: { sheet: 'cashflow', row: ['2026-12-10', 'ord_test_1043', 159.8] },
    read: (p) => complete({ sheet: text(at(p, 'sheet')), row: Array.isArray(at(p, 'row')) ? at(p, 'row') : null }),
  },
  {
    id: 'n8n',
    name: 'n8n',
    direction: 'out',
    event: 'order.created',
    from: 'data.order_id',
    to: 'Webhook node body',
    sample: { order_id: 'ord_test_1043' },
    read: (p) => complete({ order_id: text(at(p, 'order_id')) }),
  },
  {
    id: 'email',
    name: 'Email',
    direction: 'in',
    event: 'email.bounced',
    from: 'bounce.type',
    to: 'data.kind',
    signature: 'webhook-signature',
    sample: { bounce: { type: 'mailbox_full', address: 'someone@example.com' } },
    read: (p) => complete({ address: text(at(p, 'bounce.address')), kind: text(at(p, 'bounce.type')) }),
  },
];

export const findConnector = (id: string): Connector | undefined => CONNECTORS.find((c) => c.id === id);
