import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { destinations, messages } from '../db/schema';
import type { destinationInput } from '../domain/validation';
import { newSigningSecret } from '../domain/signing';
import { isAllowedDestination } from '../domain/url-guard';
import type { Services } from '../env';
import { newId, seal, unseal } from '../lib/crypto';
import { AppError, notFound } from '../lib/errors';
import { DAY } from '../lib/time';
import { assertWithinPlan } from './billing/limits';

export type Destination = typeof destinations.$inferSelect;
type Input = z.infer<typeof destinationInput>;

export const ROTATION_WINDOW = DAY;

/** What the browser is allowed to see: never the sealed secrets. */
export const view = (d: Destination, now: number) => ({
  id: d.id,
  name: d.name,
  url: d.url,
  types: d.types,
  secretTail: d.secretTail,
  rotatingUntil: d.previousUntil && d.previousUntil > now ? d.previousUntil : null,
  paused: d.paused,
});

export const listDestinations = ({ db }: Services, workspaceId: string) =>
  db
    .select()
    .from(destinations)
    .where(and(eq(destinations.workspaceId, workspaceId), isNull(destinations.deletedAt)))
    .orderBy(asc(destinations.createdAt));

export async function findDestination(services: Services, workspaceId: string, id: string): Promise<Destination> {
  const row = await services.db
    .select()
    .from(destinations)
    .where(and(eq(destinations.id, id), eq(destinations.workspaceId, workspaceId), isNull(destinations.deletedAt)))
    .get();
  if (!row) throw notFound();
  return row;
}

function checkUrl(services: Services, url: string): void {
  const insecure = services.env.ALLOW_INSECURE_DESTINATIONS === '1';
  if (!isAllowedDestination(url, insecure)) throw new AppError('invalid', 400, { url: 'url_not_public' });
}

async function sealedSecret(services: Services) {
  const secret = newSigningSecret();
  return { secret, columns: { secretSealed: await seal(secret, services.env.DATA_KEY), secretTail: secret.slice(-4) } };
}

export async function createDestination(services: Services, workspaceId: string, input: Input) {
  checkUrl(services, input.url);
  const existing = await listDestinations(services, workspaceId);
  if (existing.length >= 100) throw new AppError('destination_limit', 409);
  await assertWithinPlan(services, workspaceId, 'destinations');
  const { secret, columns } = await sealedSecret(services);
  const id = newId('dst');
  await services.db.insert(destinations).values({ id, workspaceId, ...input, ...columns, createdAt: services.now() });
  return { id, secret };
}

export async function updateDestination(services: Services, workspaceId: string, id: string, input: Input) {
  checkUrl(services, input.url);
  await findDestination(services, workspaceId, id);
  await services.db.update(destinations).set(input).where(eq(destinations.id, id));
}

export async function rotateSecret(services: Services, workspaceId: string, id: string): Promise<string> {
  const current = await findDestination(services, workspaceId, id);
  const { secret, columns } = await sealedSecret(services);
  await services.db
    .update(destinations)
    .set({ ...columns, previousSecretSealed: current.secretSealed, previousUntil: services.now() + ROTATION_WINDOW })
    .where(eq(destinations.id, id));
  return secret;
}

export async function setPaused(services: Services, workspaceId: string, id: string, paused: boolean) {
  await findDestination(services, workspaceId, id);
  await services.db.update(destinations).set({ paused }).where(eq(destinations.id, id));
}

/** The attempt log stays for audit; pending retries are cancelled. */
export async function deleteDestination(services: Services, workspaceId: string, id: string) {
  await findDestination(services, workspaceId, id);
  await services.db.update(destinations).set({ deletedAt: services.now() }).where(eq(destinations.id, id));
  await services.db
    .update(messages)
    .set({ status: 'cancelled', nextAt: null })
    .where(and(eq(messages.destinationId, id), inArray(messages.status, ['pending', 'retrying'])));
}

/** The current secret first, then the previous one while its rotation window is open. */
export async function activeSecrets(services: Services, destination: Destination): Promise<string[]> {
  const sealed = [destination.secretSealed];
  if (destination.previousSecretSealed && (destination.previousUntil ?? 0) > services.now()) {
    sealed.push(destination.previousSecretSealed);
  }
  return Promise.all(sealed.map((value) => unseal(value, services.env.DATA_KEY)));
}
