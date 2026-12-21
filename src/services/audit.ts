import { desc, eq } from 'drizzle-orm';
import { auditEntries } from '../db/schema';
import type { Services, SessionUser } from '../env';

export type Action =
  | 'redelivered'
  | 'retry_cancelled'
  | 'retry_rescheduled'
  | 'test_sent'
  | 'destination_added'
  | 'destination_changed'
  | 'destination_paused'
  | 'destination_resumed'
  | 'destination_deleted'
  | 'secret_rotated'
  | 'proof_created'
  | 'proof_revoked'
  | 'invited'
  | 'role_changed'
  | 'access_removed'
  | 'key_created'
  | 'key_revoked'
  | 'inbound_reset'
  | 'exported'
  | 'checkout_started'
  | 'order_cancelled';

export async function recordActor(
  services: Services,
  workspaceId: string,
  actor: string,
  action: Action,
  subject = '',
): Promise<void> {
  await services.db.insert(auditEntries).values({ workspaceId, at: services.now(), actor, action, subject });
}

export async function record(services: Services, user: SessionUser, action: Action, subject = ''): Promise<void> {
  await recordActor(services, user.workspaceId, user.name, action, subject);
}

export const listAudit = (services: Services, workspaceId: string) =>
  services.db
    .select({
      at: auditEntries.at,
      actor: auditEntries.actor,
      action: auditEntries.action,
      subject: auditEntries.subject,
    })
    .from(auditEntries)
    .where(eq(auditEntries.workspaceId, workspaceId))
    .orderBy(desc(auditEntries.at), desc(auditEntries.id))
    .limit(200);
