import { and, desc, eq, isNull } from 'drizzle-orm';
import { apiKeys } from '../db/schema';
import type { Services } from '../env';
import { newId, randomToken, sha256Hex } from '../lib/crypto';
import { AppError, notFound } from '../lib/errors';
import { assertWithinPlan } from './billing/limits';

export const listKeys = ({ db }: Services, workspaceId: string) =>
  db
    .select({ id: apiKeys.id, name: apiKeys.name, tail: apiKeys.tail, createdAt: apiKeys.createdAt })
    .from(apiKeys)
    .where(and(eq(apiKeys.workspaceId, workspaceId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));

/** The key is returned once; only its hash is stored. */
export async function createKey(services: Services, workspaceId: string, name: string): Promise<string> {
  await assertWithinPlan(services, workspaceId, 'apiKeys');
  const key = `mk_${randomToken(24)}`;
  await services.db.insert(apiKeys).values({
    id: newId('key'),
    workspaceId,
    name,
    hash: await sha256Hex(key),
    tail: key.slice(-4),
    createdAt: services.now(),
  });
  return key;
}

export async function revokeKey(services: Services, workspaceId: string, id: string): Promise<void> {
  const row = await services.db
    .update(apiKeys)
    .set({ revokedAt: services.now() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.workspaceId, workspaceId), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id })
    .get();
  if (!row) throw notFound();
}

export async function keyOwner(services: Services, key: string): Promise<string> {
  const row = await services.db
    .select({ workspaceId: apiKeys.workspaceId })
    .from(apiKeys)
    .where(and(eq(apiKeys.hash, await sha256Hex(key)), isNull(apiKeys.revokedAt)))
    .get();
  if (!row) throw new AppError('bad_api_key', 401);
  return row.workspaceId;
}
