/** Plan ceilings. They apply only where billing is enabled, never to the operator's workspace. */
import { and, count, eq, gt, isNull } from 'drizzle-orm';
import { apiKeys, destinations, messages, users, workspaces } from '../../db/schema';
import { activePlan, EVENTS_WINDOW, LIMITS, type PlanId, type Resource } from '../../domain/plans';
import type { Services } from '../../env';
import { AppError } from '../../lib/errors';
import { billingConfig } from './config';

export async function currentPlan(services: Services, workspaceId: string) {
  const row = await services.db
    .select({ plan: workspaces.plan, until: workspaces.planUntil })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .get();
  const plan: PlanId = row ? activePlan(row.plan, row.until, services.now()) : 'free';
  return { plan, until: plan === 'free' ? null : (row?.until ?? null) };
}

export async function usage(services: Services, workspaceId: string, resource: Resource): Promise<number> {
  const { db, now } = services;
  const queries = {
    destinations: () =>
      db
        .select({ n: count() })
        .from(destinations)
        .where(and(eq(destinations.workspaceId, workspaceId), isNull(destinations.deletedAt)))
        .get(),
    members: () => db.select({ n: count() }).from(users).where(eq(users.workspaceId, workspaceId)).get(),
    apiKeys: () =>
      db
        .select({ n: count() })
        .from(apiKeys)
        .where(and(eq(apiKeys.workspaceId, workspaceId), isNull(apiKeys.revokedAt)))
        .get(),
    events: () =>
      db
        .select({ n: count() })
        .from(messages)
        .where(and(eq(messages.workspaceId, workspaceId), gt(messages.createdAt, now() - EVENTS_WINDOW)))
        .get(),
  };
  return (await queries[resource]())?.n ?? 0;
}

export async function assertWithinPlan(services: Services, workspaceId: string, resource: Resource, adding = 1) {
  if (!billingConfig(services.env).enabled || services.env.CONNECTORS_WORKSPACE_ID === workspaceId) return;
  const { plan } = await currentPlan(services, workspaceId);
  if ((await usage(services, workspaceId, resource)) + adding > LIMITS[plan][resource]) {
    throw new AppError('plan_limit', 402);
  }
}
