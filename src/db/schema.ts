import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const workspaces = sqliteTable('workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  demo: integer('demo', { mode: 'boolean' }).notNull().default(false),
  inboundTokenHash: text('inbound_token_hash').notNull(),
  inboundTokenSealed: text('inbound_token_sealed').notNull(),
  plan: text('plan', { enum: ['free', 'studio', 'agency'] })
    .notNull()
    .default('free'),
  planUntil: integer('plan_until'),
  createdAt: integer('created_at').notNull(),
});

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash'),
  role: text('role', { enum: ['owner', 'operator', 'viewer'] }).notNull(),
  createdAt: integer('created_at').notNull(),
});

export const sessions = sqliteTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: integer('expires_at').notNull(),
});

export const accessTokens = sqliteTable('access_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: integer('expires_at').notNull(),
  usedAt: integer('used_at'),
});

export const rateLimits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  windowStart: integer('window_start').notNull(),
});

const ownedBy = () =>
  text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' });

export const destinations = sqliteTable(
  'destinations',
  {
    id: text('id').primaryKey(),
    workspaceId: ownedBy(),
    name: text('name').notNull(),
    url: text('url').notNull(),
    types: text('types', { mode: 'json' }).$type<string[]>().notNull(),
    secretSealed: text('secret_sealed').notNull(),
    secretTail: text('secret_tail').notNull(),
    previousSecretSealed: text('previous_secret_sealed'),
    previousUntil: integer('previous_until'),
    paused: integer('paused', { mode: 'boolean' }).notNull().default(false),
    deletedAt: integer('deleted_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('destinations_workspace').on(t.workspaceId)],
);

export const messages = sqliteTable(
  'messages',
  {
    id: text('id').primaryKey(),
    workspaceId: ownedBy(),
    destinationId: text('destination_id')
      .notNull()
      .references(() => destinations.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    body: text('body').notNull(),
    status: text('status', { enum: ['pending', 'retrying', 'delivered', 'failed', 'cancelled'] }).notNull(),
    attemptCount: integer('attempt_count').notNull().default(0),
    nextAt: integer('next_at'),
    leaseUntil: integer('lease_until'),
    idempotencyKey: text('idempotency_key'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    index('messages_workspace_time').on(t.workspaceId, t.createdAt),
    index('messages_due').on(t.status, t.nextAt),
    uniqueIndex('messages_idempotency').on(t.workspaceId, t.destinationId, t.idempotencyKey),
  ],
);

export const attempts = sqliteTable(
  'attempts',
  {
    messageId: text('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    n: integer('n').notNull(),
    at: integer('at').notNull(),
    code: integer('code').notNull(),
    durationMs: integer('duration_ms').notNull(),
    signature: text('signature').notNull(),
    responseHeaders: text('response_headers').notNull(),
    responseBody: text('response_body').notNull(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.n] })],
);

export const proofs = sqliteTable('proofs', {
  tokenHash: text('token_hash').primaryKey(),
  workspaceId: ownedBy(),
  messageId: text('message_id')
    .notNull()
    .references(() => messages.id, { onDelete: 'cascade' }),
  expiresAt: integer('expires_at').notNull(),
  revokedAt: integer('revoked_at'),
});

export const apiKeys = sqliteTable('api_keys', {
  id: text('id').primaryKey(),
  workspaceId: ownedBy(),
  name: text('name').notNull(),
  scope: text('scope', { enum: ['publish', 'module'] })
    .notNull()
    .default('publish'),
  hash: text('hash').notNull().unique(),
  tail: text('tail').notNull(),
  createdAt: integer('created_at').notNull(),
  revokedAt: integer('revoked_at'),
});

export const auditEntries = sqliteTable(
  'audit_entries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: ownedBy(),
    at: integer('at').notNull(),
    actor: text('actor').notNull(),
    action: text('action').notNull(),
    subject: text('subject').notNull().default(''),
  },
  (t) => [index('audit_workspace').on(t.workspaceId, t.at)],
);

export const connectorRuns = sqliteTable(
  'connector_runs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    workspaceId: ownedBy(),
    connector: text('connector').notNull(),
    at: integer('at').notNull(),
    source: text('source', { enum: ['sample', 'inbound'] }).notNull(),
    delivered: integer('delivered_to').notNull(),
    error: text('error'),
  },
  (t) => [index('runs_workspace').on(t.workspaceId, t.at)],
);

export const quotes = sqliteTable('quotes', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  what: text('what').notNull(),
  createdAt: integer('created_at').notNull(),
});

export const billingOrders = sqliteTable(
  'billing_orders',
  {
    id: text('id').primaryKey(),
    workspaceId: ownedBy(),
    plan: text('plan', { enum: ['studio', 'agency'] }).notNull(),
    totalCents: integer('total_cents').notNull(),
    paidCents: integer('paid_cents').notNull().default(0),
    currency: text('currency').notNull(),
    status: text('status', { enum: ['open', 'paid', 'cancelled'] })
      .notNull()
      .default('open'),
    createdAt: integer('created_at').notNull(),
    paidAt: integer('paid_at'),
  },
  (t) => [index('billing_orders_workspace').on(t.workspaceId, t.createdAt)],
);

export const billingPayments = sqliteTable(
  'billing_payments',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => billingOrders.id, { onDelete: 'cascade' }),
    provider: text('provider', { enum: ['stripe', 'mercado-pago'] }).notNull(),
    /** Checkout session or preference id. */
    providerRef: text('provider_ref').notNull(),
    /** The charge that settled it: PaymentIntent or Mercado Pago payment id. */
    intentRef: text('intent_ref'),
    amountCents: integer('amount_cents').notNull(),
    installments: integer('installments').notNull(),
    status: text('status', { enum: ['pending', 'paid', 'failed', 'refunded'] })
      .notNull()
      .default('pending'),
    createdAt: integer('created_at').notNull(),
    paidAt: integer('paid_at'),
  },
  (t) => [index('billing_payments_order').on(t.orderId)],
);
