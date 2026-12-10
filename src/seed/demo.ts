/**
 * The demonstration workspace: real signatures and real attempt rows on example.* addresses,
 * so every screen shows what the product looks like with data in it. The rows are labeled
 * demo through the workspace flag; nothing here belongs to a real customer.
 */
import { eq } from 'drizzle-orm';
import {
  attempts,
  auditEntries,
  connectorRuns,
  destinations,
  messages,
  sessions,
  users,
  workspaces,
} from '../db/schema';
import type { Db } from '../db/client';
import { signatureHeader } from '../domain/signing';
import type { Clock } from '../lib/time';
import { MINUTE } from '../lib/time';
import { hashPassword, newId, seal, sha256Hex } from '../lib/crypto';
import { toBase64 } from '../lib/encoding';

export const DEMO_EMAIL = 'demo@marey.test';
export const DEMO_PASSWORD = 'demo-marey-2026';
export const DEMO_WORKSPACE = 'ws_demo';
export const DEMO_INBOUND_TOKEN = 'inb_demo_token_for_local_screens_only';

type SeedEnv = { DATA_KEY: string };

interface Attempt {
  code: number;
  ms: number;
}

interface Trip {
  destination: string;
  type: string;
  body: string;
  /** Minutes before "now" the event happened. */
  minutesAgo: number;
  tries: Attempt[];
  /** Hours from now until the next scheduled attempt; absent when the trip ended. */
  nextIn?: number;
}

const DEMO_DESTINATIONS = [
  {
    id: 'dst_checkout',
    name: 'Checkout',
    url: 'https://payments.example.com/hooks',
    types: ['payment.approved', 'pix.received'],
  },
  {
    id: 'dst_ops',
    name: 'Fulfillment',
    url: 'https://ops.example.com/webhooks',
    types: ['order.created', 'subscription.canceled'],
  },
  {
    id: 'dst_site',
    name: 'Marketing site',
    url: 'https://site.example.com/events',
    types: ['message.delivered', 'email.bounced'],
  },
];

const TRIPS: Trip[] = [
  {
    destination: 'dst_checkout',
    type: 'payment.approved',
    body: '{"payment_id":"pay_3091","amount":15980,"currency":"BRL"}',
    minutesAgo: 35,
    tries: [{ code: 200, ms: 61 }],
  },
  {
    destination: 'dst_checkout',
    type: 'pix.received',
    body: '{"txid":"pix_5531","amount":8750,"currency":"BRL"}',
    minutesAgo: 92,
    tries: [{ code: 200, ms: 44 }],
  },
  {
    destination: 'dst_checkout',
    type: 'payment.approved',
    body: '{"payment_id":"pay_3092","amount":24900,"currency":"BRL"}',
    minutesAgo: 143,
    tries: [
      { code: 500, ms: 812 },
      { code: 500, ms: 733 },
      { code: 200, ms: 58 },
    ],
  },
  {
    destination: 'dst_checkout',
    type: 'pix.received',
    body: '{"txid":"pix_5532","amount":4320,"currency":"BRL"}',
    minutesAgo: 201,
    tries: [{ code: 200, ms: 39 }],
  },
  {
    destination: 'dst_checkout',
    type: 'payment.approved',
    body: '{"payment_id":"pay_3093","amount":990,"currency":"BRL"}',
    minutesAgo: 267,
    tries: [{ code: 200, ms: 52 }],
  },
  {
    destination: 'dst_ops',
    type: 'order.created',
    body: '{"order_id":"ord_1043","items":2,"total":15980}',
    minutesAgo: 48,
    tries: [{ code: 200, ms: 118 }],
  },
  {
    destination: 'dst_ops',
    type: 'order.created',
    body: '{"order_id":"ord_1044","items":1,"total":4320}',
    minutesAgo: 122,
    tries: [
      { code: 503, ms: 902 },
      { code: 200, ms: 97 },
    ],
  },
  {
    destination: 'dst_ops',
    type: 'subscription.canceled',
    body: '{"subscription":"sub_88","reason":"card_declined"}',
    minutesAgo: 189,
    tries: [{ code: 503, ms: 871 }],
    nextIn: 0.5,
  },
  {
    destination: 'dst_ops',
    type: 'order.created',
    body: '{"order_id":"ord_1045","items":3,"total":35760}',
    minutesAgo: 231,
    tries: [
      { code: 0, ms: 10004 },
      { code: 503, ms: 1140 },
    ],
    nextIn: 0.75,
  },
  {
    destination: 'dst_site',
    type: 'message.delivered',
    body: '{"id":"wamid_31","status":"delivered"}',
    minutesAgo: 74,
    tries: [{ code: 200, ms: 83 }],
  },
  {
    destination: 'dst_site',
    type: 'email.bounced',
    body: '{"address":"billing@example.com","kind":"mailbox_full"}',
    minutesAgo: 176,
    tries: [
      { code: 503, ms: 640 },
      { code: 503, ms: 588 },
      { code: 500, ms: 700 },
      { code: 503, ms: 911 },
      { code: 500, ms: 652 },
      { code: 503, ms: 594 },
      { code: 503, ms: 610 },
    ],
  },
  {
    destination: 'dst_site',
    type: 'message.delivered',
    body: '{"id":"wamid_32","status":"delivered"}',
    minutesAgo: 254,
    tries: [{ code: 200, ms: 77 }],
  },
];

const RUNS = [
  { connector: 'pix', minutesAgo: 95, source: 'inbound' as const, delivered: 2, error: null },
  { connector: 'mercado-pago', minutesAgo: 144, source: 'sample' as const, delivered: 2, error: null },
  { connector: 'stripe', minutesAgo: 178, source: 'inbound' as const, delivered: 1, error: null },
  { connector: 'whatsapp', minutesAgo: 208, source: 'sample' as const, delivered: 0, error: 'payload_mismatch' },
  { connector: 'n8n', minutesAgo: 232, source: 'sample' as const, delivered: 3, error: null },
];

const AUDIT = [
  { minutesAgo: 300, actor: DEMO_EMAIL, action: 'destination_added', subject: 'Checkout' },
  { minutesAgo: 288, actor: DEMO_EMAIL, action: 'destination_added', subject: 'Fulfillment' },
  { minutesAgo: 276, actor: DEMO_EMAIL, action: 'destination_added', subject: 'Marketing site' },
  { minutesAgo: 157, actor: DEMO_EMAIL, action: 'secret_rotated', subject: 'Checkout' },
  { minutesAgo: 99, actor: DEMO_EMAIL, action: 'test_sent', subject: 'Checkout' },
  { minutesAgo: 55, actor: DEMO_EMAIL, action: 'redelivered', subject: '2' },
];

const newSigningSecret = (): string => `whsec_${toBase64(crypto.getRandomValues(new Uint8Array(24)))}`;

/** The message row plus one attempt row per try, each signed with the real demo secret. */
async function seedTrip(db: Db, env: SeedEnv, now: number, secrets: Map<string, string[]>, trip: Trip) {
  const id = newId('msg');
  const firstAt = now - trip.minutesAgo * MINUTE;
  const GAP = 2 * MINUTE;
  const final = trip.tries.at(-1)?.code ?? 0;
  const delivered = final >= 200 && final < 300;
  const nextAt = trip.nextIn === undefined ? null : now + trip.nextIn * 60 * MINUTE;
  const status = delivered ? 'delivered' : nextAt ? 'retrying' : 'failed';
  const secretsOf = secrets.get(trip.destination) ?? [];
  const tries = await Promise.all(
    trip.tries.map(async (attempt, n) => ({
      messageId: id,
      n: n + 1,
      at: firstAt + n * GAP,
      code: attempt.code,
      durationMs: attempt.ms,
      signature: await signatureHeader(secretsOf, id, Math.floor((firstAt + n * GAP) / 1000), trip.body),
      responseHeaders: attempt.code === 0 ? '' : 'content-type: text/plain\nserver: demo-endpoint',
      responseBody: attempt.code === 0 ? 'connection failed' : attempt.code < 300 ? '{"received":true}' : 'unavailable',
    })),
  );
  await db.insert(messages).values({
    id,
    workspaceId: DEMO_WORKSPACE,
    destinationId: trip.destination,
    type: trip.type,
    body: trip.body,
    status,
    attemptCount: trip.tries.length,
    nextAt,
    createdAt: firstAt,
  });
  await db.insert(attempts).values(tries);
}

/** Rebuilds the demo workspace from scratch, so every run produces the same screens. */
export async function seedDemo(db: Db, env: SeedEnv, now: Clock): Promise<{ email: string; password: string }> {
  const created = now() - 3 * 24 * 60 * MINUTE;
  await db.delete(workspaces).where(eq(workspaces.id, DEMO_WORKSPACE));
  await db.delete(users).where(eq(users.email, DEMO_EMAIL));
  await db.insert(workspaces).values({
    id: DEMO_WORKSPACE,
    name: 'Marey Demo',
    demo: true,
    inboundTokenHash: await sha256Hex(DEMO_INBOUND_TOKEN),
    inboundTokenSealed: await seal(DEMO_INBOUND_TOKEN, env.DATA_KEY),
    createdAt: created,
  });
  await db.insert(users).values({
    id: 'usr_demo',
    workspaceId: DEMO_WORKSPACE,
    email: DEMO_EMAIL,
    name: 'Demo',
    passwordHash: await hashPassword(DEMO_PASSWORD),
    role: 'owner',
    createdAt: created,
  });
  const secrets = new Map<string, string[]>();
  for (const [index, destination] of DEMO_DESTINATIONS.entries()) {
    const secret = newSigningSecret();
    secrets.set(destination.id, [secret]);
    await db.insert(destinations).values({
      ...destination,
      workspaceId: DEMO_WORKSPACE,
      secretSealed: await seal(secret, env.DATA_KEY),
      secretTail: secret.slice(-4),
      createdAt: now() - (300 - index * 12) * MINUTE,
    });
  }
  for (const trip of TRIPS) await seedTrip(db, env, now(), secrets, trip);
  await db
    .insert(connectorRuns)
    .values(
      RUNS.map(({ minutesAgo, ...run }) => ({ ...run, at: now() - minutesAgo * MINUTE, workspaceId: DEMO_WORKSPACE })),
    );
  await db.insert(auditEntries).values(
    AUDIT.map(({ minutesAgo, ...entry }) => ({
      ...entry,
      at: now() - minutesAgo * MINUTE,
      workspaceId: DEMO_WORKSPACE,
    })),
  );
  return { email: DEMO_EMAIL, password: DEMO_PASSWORD };
}

/** Drops the demo sessions so a fresh sign-in is always possible after seeding. */
export async function clearDemoSessions(db: Db): Promise<void> {
  const demo = await db.select({ id: users.id }).from(users).where(eq(users.email, DEMO_EMAIL)).get();
  if (demo) await db.delete(sessions).where(eq(sessions.userId, demo.id));
}
