import { and, eq, inArray } from 'drizzle-orm';
import { messages } from '../db/schema';
import type { Services } from '../env';
import { AppError } from '../lib/errors';
import { BATCH, deliver, redeliverNow } from './delivery';
import { findMessage } from './timetable';

export async function redeliverOne(services: Services, workspaceId: string, id: string): Promise<number> {
  const { message, destination } = await findMessage(services, workspaceId, id);
  if (destination.deletedAt || message.status === 'cancelled') throw new AppError('destination_deleted', 409);
  if (destination.paused) throw new AppError('destination_paused', 409);
  const code = await redeliverNow(services, id);
  if (code === null) throw new AppError('already_sending', 409);
  return code;
}

/**
 * Re-queues exactly the unfinished messages the person confirmed. The first batch is sent now
 * and the scheduler picks up the rest.
 */
export async function redeliverMany(services: Services, workspaceId: string, ids: string[]): Promise<number> {
  const queued: string[] = [];
  for (let i = 0; i < ids.length; i += 90) {
    const rows = await services.db
      .update(messages)
      .set({ status: 'retrying', nextAt: services.now() })
      .where(
        and(
          eq(messages.workspaceId, workspaceId),
          inArray(messages.id, ids.slice(i, i + 90)),
          inArray(messages.status, ['pending', 'retrying', 'failed']),
        ),
      )
      .returning({ id: messages.id });
    queued.push(...rows.map((r) => r.id));
  }
  await Promise.all(queued.slice(0, BATCH).map((id) => deliver(services, id)));
  return queued.length;
}
