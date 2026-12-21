import { and, desc, eq, isNull } from 'drizzle-orm';
import { apiKeys } from '../db/schema';
import type { ApiKeyScope } from '../domain/ecosystem';
import type { Services } from '../env';
import { newId, randomToken, sha256Hex } from '../lib/crypto';
import { AppError, notFound } from '../lib/errors';
import { assertWithinPlan } from './billing/limits';

export interface AuthenticatedKey {
  id: string;
  name: string;
  workspaceId: string;
  scope: ApiKeyScope;
}

export const listKeys = ({ db }: Services, workspaceId: string) =>
  db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      scope: apiKeys.scope,
      tail: apiKeys.tail,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.workspaceId, workspaceId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));

/** The key is returned once; only its hash is stored. */
export async function createKey(
  services: Services,
  workspaceId: string,
  name: string,
  scope: ApiKeyScope = 'publish',
): Promise<string> {
  await assertWithinPlan(services, workspaceId, 'apiKeys');
  const key = `mk_${randomToken(24)}`;
  await services.db.insert(apiKeys).values({
    id: newId('key'),
    workspaceId,
    name,
    scope,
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

export async function authenticateKey(
  services: Services,
  key: string,
  requiredScope: ApiKeyScope,
): Promise<AuthenticatedKey> {
  const row = await services.db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      workspaceId: apiKeys.workspaceId,
      scope: apiKeys.scope,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.hash, await sha256Hex(key)), isNull(apiKeys.revokedAt)))
    .get();
  if (!row) throw new AppError('bad_api_key', 401);
  if (row.scope !== requiredScope) throw new AppError('scope_forbidden', 403);
  return row;
}

export async function keyOwner(
  services: Services,
  key: string,
  requiredScope: ApiKeyScope = 'publish',
): Promise<string> {
  const auth = await authenticateKey(services, key, requiredScope);
  return auth.workspaceId;
}
