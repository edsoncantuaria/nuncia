import { and, eq, gt } from 'drizzle-orm';
import type { z } from 'zod';
import { sessions, users, workspaces } from '../db/schema';
import type { Services, SessionUser } from '../env';
import { hashPassword, newId, randomToken, seal, sha256Hex, verifyPassword } from '../lib/crypto';
import { AppError } from '../lib/errors';
import { DAY } from '../lib/time';
import type { loginInput, registerInput } from '../domain/validation';

export const SESSION_TTL = 14 * DAY;

export async function startSession({ db, now }: Services, userId: string): Promise<string> {
  const token = randomToken();
  await db.insert(sessions).values({ tokenHash: await sha256Hex(token), userId, expiresAt: now() + SESSION_TTL });
  return token;
}

export async function newInboundToken(services: Services) {
  const token = randomToken(24);
  return { token, hash: await sha256Hex(token), sealed: await seal(token, services.env.DATA_KEY) };
}

export async function register(services: Services, input: z.infer<typeof registerInput>): Promise<string> {
  const { db, now } = services;
  const taken = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).get();
  if (taken) throw new AppError('email_taken', 409, { email: 'email_taken' });
  const workspaceId = newId('ws');
  const userId = newId('usr');
  const inbound = await newInboundToken(services);
  await db.insert(workspaces).values({
    id: workspaceId,
    name: input.name,
    inboundTokenHash: inbound.hash,
    inboundTokenSealed: inbound.sealed,
    createdAt: now(),
  });
  const passwordHash = await hashPassword(input.password);
  await db.insert(users).values({
    id: userId,
    workspaceId,
    email: input.email,
    name: input.name,
    passwordHash,
    role: 'owner',
    createdAt: now(),
  });
  return startSession(services, userId);
}

/** Compared against when the address is unknown, so both answers take the same time. */
const DECOY = 'pbkdf2$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

export async function login(services: Services, input: z.infer<typeof loginInput>): Promise<string> {
  const user = await services.db.select().from(users).where(eq(users.email, input.email)).get();
  const valid = await verifyPassword(input.password, user?.passwordHash ?? DECOY);
  if (!user || !valid) throw new AppError('bad_credentials', 401);
  return startSession(services, user.id);
}

export async function logout({ db }: Services, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, await sha256Hex(token)));
}

export async function sessionUser({ db, now }: Services, token: string): Promise<SessionUser | null> {
  const row = await db
    .select({
      userId: users.id,
      workspaceId: users.workspaceId,
      workspace: workspaces.name,
      demo: workspaces.demo,
      name: users.name,
      email: users.email,
      role: users.role,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(workspaces, eq(workspaces.id, users.workspaceId))
    .where(and(eq(sessions.tokenHash, await sha256Hex(token)), gt(sessions.expiresAt, now())))
    .get();
  return row ?? null;
}
