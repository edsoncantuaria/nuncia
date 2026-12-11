import { and, asc, eq, ne } from 'drizzle-orm';
import type { z } from 'zod';
import { users } from '../db/schema';
import type { inviteInput } from '../domain/validation';
import type { Role } from '../domain/roles';
import type { Services } from '../env';
import { newId } from '../lib/crypto';
import { AppError, notFound } from '../lib/errors';
import { createLink, INVITE_TTL } from './access-links';
import { assertWithinPlan } from './billing/limits';
import { inviteMail } from './mail/templates';

export const listMembers = ({ db }: Services, workspaceId: string) =>
  db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(users)
    .where(eq(users.workspaceId, workspaceId))
    .orderBy(asc(users.createdAt));

/** The link goes only to the invited address; if it cannot be mailed, nobody is added. */
export async function invite(services: Services, workspaceId: string, input: z.infer<typeof inviteInput>) {
  const { db, now } = services;
  const taken = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).get();
  if (taken) throw new AppError('email_taken', 409, { email: 'email_taken' });
  await assertWithinPlan(services, workspaceId, 'members');
  const id = newId('usr');
  const { name, email, role } = input;
  await db.insert(users).values({ id, workspaceId, name, email, role, createdAt: now() });
  const link = await createLink(services, id, INVITE_TTL);
  const mailed = await services.sendMail(inviteMail(email, input.lang, link));
  if (!mailed) {
    await db.delete(users).where(eq(users.id, id));
    throw new AppError('mail_unavailable', 503);
  }
  return { mailed };
}

const otherMember = (workspaceId: string, id: string) =>
  and(eq(users.id, id), eq(users.workspaceId, workspaceId), ne(users.role, 'owner'));

export async function changeRole(services: Services, workspaceId: string, id: string, role: Role): Promise<string> {
  const row = await services.db
    .update(users)
    .set({ role })
    .where(otherMember(workspaceId, id))
    .returning({ name: users.name })
    .get();
  if (!row) throw notFound();
  return row.name;
}

export async function removeMember(services: Services, workspaceId: string, id: string): Promise<string> {
  const row = await services.db.delete(users).where(otherMember(workspaceId, id)).returning({ name: users.name }).get();
  if (!row) throw notFound();
  return row.name;
}
