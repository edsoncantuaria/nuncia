/** The durable queue: due messages live in D1 and a lease stops two workers from sending the same one. */
import { and, asc, eq, inArray, isNull, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { attempts, destinations, messages } from '../db/schema';
import { decide } from '../domain/retry';
import type { Services } from '../env';
import { SECOND } from '../lib/time';
import { activeSecrets } from './destinations';
import { send } from './send';

const LEASE = 30 * SECOND;
/** Workers allow 50 subrequests per invocation on the free plan; stay well below. */
export const BATCH = 20;

async function claim(services: Services, id: string, extra: SQL | undefined) {
  const now = services.now();
  const free = or(isNull(messages.leaseUntil), lt(messages.leaseUntil, now));
  return services.db
    .update(messages)
    .set({ leaseUntil: now + LEASE })
    .where(and(eq(messages.id, id), free, extra))
    .returning()
    .get();
}

async function attempt(services: Services, message: typeof messages.$inferSelect): Promise<number | null> {
  const destination = await services.db
    .select()
    .from(destinations)
    .where(and(eq(destinations.id, message.destinationId), isNull(destinations.deletedAt)))
    .get();
  if (!destination || destination.paused) {
    await services.db.update(messages).set({ leaseUntil: null }).where(eq(messages.id, message.id));
    return null;
  }
  const secrets = await activeSecrets(services, destination);
  const sent = await send(services, { url: destination.url, id: message.id, body: message.body, secrets });
  const n = message.attemptCount + 1;
  const outcome = decide(sent.code, n, services.now());
  await services.db.insert(attempts).values({ messageId: message.id, n, ...sent });
  await services.db
    .update(messages)
    .set({ ...outcome, attemptCount: n, leaseUntil: null })
    .where(eq(messages.id, message.id));
  return sent.code;
}

/** First send and scheduled retries. Returns the status code, or null when nothing was sent. */
export async function deliver(services: Services, id: string): Promise<number | null> {
  const message = await claim(services, id, inArray(messages.status, ['pending', 'retrying']));
  return message ? attempt(services, message) : null;
}

/** A person asked for it, so delivered and failed messages are sent again with the same id. */
export async function redeliverNow(services: Services, id: string): Promise<number | null> {
  const message = await claim(services, id, ne(messages.status, 'cancelled'));
  return message ? attempt(services, message) : null;
}

export async function deliverDue(services: Services, limit = BATCH): Promise<number> {
  const due = await services.db
    .select({ id: messages.id })
    .from(messages)
    .innerJoin(destinations, eq(destinations.id, messages.destinationId))
    .where(
      and(
        inArray(messages.status, ['pending', 'retrying']),
        lte(messages.nextAt, services.now()),
        eq(destinations.paused, false),
        or(isNull(messages.leaseUntil), sql`${messages.leaseUntil} < ${services.now()}`),
      ),
    )
    .orderBy(asc(messages.nextAt))
    .limit(limit);
  const results = await Promise.all(due.map((row) => deliver(services, row.id)));
  return results.filter((code) => code !== null).length;
}
