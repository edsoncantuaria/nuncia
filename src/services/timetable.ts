/** Read side of the timetable, the delivery detail and the export. */
import { and, desc, eq, gte, inArray, or } from 'drizzle-orm';
import { attempts, destinations, messages } from '../db/schema';
import type { Services } from '../env';
import { notFound } from '../lib/errors';
import { DAY } from '../lib/time';
import { listDestinations, view } from './destinations';

const MAX_MESSAGES = 500;
type MessageRow = typeof messages.$inferSelect;

async function attemptsOf(services: Services, ids: string[]) {
  const rows: (typeof attempts.$inferSelect)[] = [];
  // D1 accepts at most 100 bound parameters per statement.
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    rows.push(...(await services.db.select().from(attempts).where(inArray(attempts.messageId, chunk))));
  }
  return rows.sort((a, b) => a.n - b.n);
}

const summary = (m: MessageRow, tries: (typeof attempts.$inferSelect)[]) => ({
  id: m.id,
  destinationId: m.destinationId,
  type: m.type,
  status: m.status,
  createdAt: m.createdAt,
  nextAt: m.status === 'pending' || m.status === 'retrying' ? m.nextAt : null,
  attempts: tries.map((a) => ({ at: a.at, code: a.code, ms: a.durationMs })),
});

/** The last 24 hours plus everything still waiting for someone. */
export async function timetable(services: Services, workspaceId: string) {
  const now = services.now();
  const open = inArray(messages.status, ['pending', 'retrying', 'failed']);
  const rows = await services.db
    .select()
    .from(messages)
    .where(and(eq(messages.workspaceId, workspaceId), or(gte(messages.createdAt, now - DAY), open)))
    .orderBy(desc(messages.createdAt))
    .limit(MAX_MESSAGES);
  const tries = Map.groupBy(
    await attemptsOf(
      services,
      rows.map((m) => m.id),
    ),
    (a) => a.messageId,
  );
  const found = await listDestinations(services, workspaceId);
  const live = new Set(found.map((d) => d.id));
  return {
    now,
    destinations: found.map((d) => view(d, now)),
    messages: rows.filter((m) => live.has(m.destinationId)).map((m) => summary(m, tries.get(m.id) ?? [])),
  };
}

export async function findMessage(services: Services, workspaceId: string, id: string) {
  const row = await services.db
    .select({ message: messages, destination: destinations })
    .from(messages)
    .innerJoin(destinations, eq(destinations.id, messages.destinationId))
    .where(and(eq(messages.id, id), eq(messages.workspaceId, workspaceId)))
    .get();
  if (!row) throw notFound();
  return row;
}

export async function deliveryDetail(services: Services, workspaceId: string, id: string) {
  const { message, destination } = await findMessage(services, workspaceId, id);
  const tries = await attemptsOf(services, [id]);
  return {
    ...summary(message, tries),
    body: message.body,
    destination: view(destination, services.now()),
    attempts: tries.map((a) => ({
      at: a.at,
      code: a.code,
      ms: a.durationMs,
      signature: a.signature,
      responseHeaders: a.responseHeaders,
      responseBody: a.responseBody,
    })),
  };
}

export const EXPORT_COLUMNS = ['message', 'type', 'destination', 'attempt', 'time', 'status', 'ms'];

export async function exportRows(services: Services, workspaceId: string): Promise<Record<string, string | number>[]> {
  return services.db
    .select({
      message: messages.id,
      type: messages.type,
      destination: destinations.name,
      attempt: attempts.n,
      time: attempts.at,
      status: attempts.code,
      ms: attempts.durationMs,
    })
    .from(attempts)
    .innerJoin(messages, eq(messages.id, attempts.messageId))
    .innerJoin(destinations, eq(destinations.id, messages.destinationId))
    .where(eq(messages.workspaceId, workspaceId))
    .orderBy(desc(attempts.at))
    .limit(5000)
    .then((rows) => rows.map((r) => ({ ...r, time: new Date(r.time).toISOString() })));
}
