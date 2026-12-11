import { and, eq } from 'drizzle-orm';
import { messages } from '../db/schema';
import type { Services } from '../env';
import { newId } from '../lib/crypto';
import { assertWithinPlan } from './billing/limits';
import { listDestinations, type Destination } from './destinations';

export interface Event {
  type: string;
  data: Record<string, unknown>;
  idempotencyKey?: string;
}

/** Writes one message per destination before anything is sent, so a crash never loses an event. */
async function enqueue(services: Services, destination: Destination, event: Event) {
  const now = services.now();
  const id = newId('msg');
  const body = JSON.stringify({ type: event.type, timestamp: new Date(now).toISOString(), data: event.data });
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
      idempotencyKey: event.idempotencyKey ?? null,
      createdAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: messages.id })
    .get();
  if (created) return { id: created.id, duplicate: false };
  const existing = await services.db
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.destinationId, destination.id), eq(messages.idempotencyKey, event.idempotencyKey ?? '')))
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
  return enqueue(services, destination, { type: destination.types[0] ?? 'order.created', data: { test: true } });
}
