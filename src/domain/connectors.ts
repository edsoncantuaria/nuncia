/**
 * Connector contracts: how an incoming payload becomes an event. The samples are simplified
 * documents written for this project, not official integrations.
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
    from: 'statuses.0.status',
    to: 'data.status',
    sample: { statuses: [{ id: 'wamid.DEMO', status: 'delivered' }] },
    read: (p) => complete({ id: text(at(p, 'statuses.0.id')), status: text(at(p, 'statuses.0.status')) }),
  },
  {
    id: 'pix',
    name: 'Pix',
    direction: 'in',
    event: 'pix.received',
    from: 'pix.0.valor',
    to: 'data.amount',
    sample: { pix: [{ txid: 'pix_demo_5531', valor: '87.50' }] },
    read: (p) => complete({ txid: text(at(p, 'pix.0.txid')), amount: cents(at(p, 'pix.0.valor')), currency: 'BRL' }),
  },
  {
    id: 'mercado-pago',
    name: 'Mercado Pago',
    direction: 'in',
    event: 'payment.approved',
    from: 'data.id',
    to: 'data.payment_id',
    sample: { action: 'payment.updated', data: { id: 'demo_8812' } },
    read: (p) => complete({ payment_id: text(at(p, 'data.id')), action: text(at(p, 'action')) }),
  },
  {
    id: 'stripe',
    name: 'Stripe',
    direction: 'in',
    event: 'payment.approved',
    from: 'data.object.amount_total',
    to: 'data.amount',
    sample: { type: 'checkout.session.completed', data: { object: { amount_total: 24900 } } },
    read: (p) => complete({ source_type: text(at(p, 'type')), amount: count(at(p, 'data.object.amount_total')) }),
  },
  {
    id: 'google-sheets',
    name: 'Google Sheets',
    direction: 'out',
    event: 'row.appended',
    from: 'data.row',
    to: 'your Apps Script',
    sample: { sheet: 'cashflow-demo', row: ['2026-12-10', 'ord_demo_1043', 159.8] },
    read: (p) => complete({ sheet: text(at(p, 'sheet')), row: Array.isArray(at(p, 'row')) ? at(p, 'row') : null }),
  },
  {
    id: 'n8n',
    name: 'n8n',
    direction: 'out',
    event: 'order.created',
    from: 'data.order_id',
    to: 'Webhook node body',
    sample: { order_id: 'ord_demo_1043' },
    read: (p) => complete({ order_id: text(at(p, 'order_id')) }),
  },
  {
    id: 'email',
    name: 'Email',
    direction: 'in',
    event: 'email.bounced',
    from: 'bounce.type',
    to: 'data.kind',
    sample: { bounce: { type: 'mailbox_full', address: 'someone@example.com' } },
    read: (p) => complete({ address: text(at(p, 'bounce.address')), kind: text(at(p, 'bounce.type')) }),
  },
];

export const findConnector = (id: string): Connector | undefined => CONNECTORS.find((c) => c.id === id);
