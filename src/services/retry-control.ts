/** A person can stop a scheduled retry for good, or move it to another time. */
import { and, eq, inArray } from 'drizzle-orm';
import { messages } from '../db/schema';
import type { Services } from '../env';
import { AppError } from '../lib/errors';
import { MINUTE } from '../lib/time';
import { findMessage } from './timetable';

const SCHEDULED = ['pending', 'retrying'] as const;

async function change(
  services: Services,
  workspaceId: string,
  id: string,
  set: { status?: 'cancelled'; nextAt: number | null },
) {
  await findMessage(services, workspaceId, id);
  const rows = await services.db
    .update(messages)
    .set(set)
    .where(and(eq(messages.id, id), eq(messages.workspaceId, workspaceId), inArray(messages.status, SCHEDULED)))
    .returning({ id: messages.id });
  if (!rows.length) throw new AppError('not_scheduled', 409);
}

/** The attempt log stays; the message leaves the queue and can still be redelivered by hand. */
export const cancelRetry = (services: Services, workspaceId: string, id: string) =>
  change(services, workspaceId, id, { status: 'cancelled', nextAt: null });

export async function rescheduleRetry(
  services: Services,
  workspaceId: string,
  id: string,
  minutes: number,
): Promise<number> {
  const nextAt = services.now() + minutes * MINUTE;
  await change(services, workspaceId, id, { nextAt });
  return nextAt;
}
