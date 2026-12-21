import { and, eq } from 'drizzle-orm';
import { messages } from '../db/schema';
import { ECOSYSTEM_CONTRACT_VERSION, isEcosystemEvent, type EcosystemEnvelope } from '../domain/ecosystem';
import type { Services } from '../env';
import { newId } from '../lib/crypto';
import { assertWithinPlan } from './billing/limits';
import { listDestinations, type Destination } from './destinations';

export interface Event {
  type: string;
  data: Record<string, unknown>;
  idempotencyKey?: string;
  envelope?: EcosystemEnvelope;
}

/** Writes one message per destination before anything is sent, so a crash never loses an event. */
async function enqueue(services: Services, destination: Destination, event: Event) {
  const now = services.now();
  const id = newId('msg');
  const idempotencyKey = event.envelope?.idempotency_key ?? event.idempotencyKey ?? null;
  const body = event.envelope
    ? JSON.stringify(event.envelope)
    : JSON.stringify({ type: event.type, timestamp: new Date(now).toISOString(), data: event.data });
  const created = await services.db
    .insert(messages)
    .values({
      id,
      workspaceId: destination.workspaceId,
      destinationId: destination.id,
      type: event.type,
      body,
      status: 'pending',
      nextAt: now,
      idempotencyKey,
      createdAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: messages.id })
    .get();
  if (created) return { id: created.id, duplicate: false };
  const existing = await services.db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.workspaceId, destination.workspaceId),
        eq(messages.destinationId, destination.id),
        eq(messages.idempotencyKey, idempotencyKey ?? ''),
      ),
    )
    .get();
  return { id: existing?.id ?? id, duplicate: true };
}

export async function publish(services: Services, workspaceId: string, event: Event) {
  const all = await listDestinations(services, workspaceId);
  const subscribed = all.filter((d) => d.types.includes(event.type));
  if (subscribed.length) await assertWithinPlan(services, workspaceId, 'events', subscribed.length);
  return Promise.all(subscribed.map((d) => enqueue(services, d, event)));
}

export async function publishTest(services: Services, destination: Destination) {
  await assertWithinPlan(services, destination.workspaceId, 'events');
  const type = destination.types[0] ?? 'order.created';
  if (isEcosystemEvent(type)) {
    const now = services.now();
    const id = newId('evt');
    const envelope: EcosystemEnvelope = {
      id,
      type,
      version: ECOSYSTEM_CONTRACT_VERSION,
      occurred_at: new Date(now).toISOString(),
      source: 'nuncia',
      environment: 'sandbox',
      tenant_ref: destination.workspaceId,
      idempotency_key: id,
      data: { test: true },
    };
    return enqueue(services, destination, { type, data: envelope.data, idempotencyKey: id, envelope });
  }
  return enqueue(services, destination, { type, data: { test: true } });
}
