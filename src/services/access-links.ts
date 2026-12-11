/** Single-use links for password recovery and invitations. */
import { and, eq, gt, isNull } from 'drizzle-orm';
import { accessTokens, sessions, users } from '../db/schema';
import type { Services } from '../env';
import { hashPassword, randomToken, sha256Hex } from '../lib/crypto';
import { AppError } from '../lib/errors';
import { DAY, MINUTE } from '../lib/time';
import { smtpConfig } from './mail/mailer';
import { resetMail, type Lang } from './mail/templates';

export const RESET_TTL = 30 * MINUTE;
export const INVITE_TTL = 7 * DAY;

export async function createLink(services: Services, userId: string, ttl: number): Promise<string> {
  const token = randomToken();
  await services.db
    .insert(accessTokens)
    .values({ tokenHash: await sha256Hex(token), userId, expiresAt: services.now() + ttl });
  // The token travels in the fragment, which never reaches server logs or Referer headers.
  return `${services.env.APP_URL}/recover#${token}`;
}

/**
 * Answers the same way for known and unknown addresses, including when the mail server is down:
 * an unknown address probes the server, so the answer never reveals whether the account exists.
 */
export async function requestReset(services: Services, email: string, lang: Lang): Promise<void> {
  if (!smtpConfig(services.env)) throw new AppError('mail_unavailable', 503);
  const user = await services.db.select({ id: users.id }).from(users).where(eq(users.email, email)).get();
  const sent = user
    ? await services.sendMail(resetMail(email, lang, await createLink(services, user.id, RESET_TTL)))
    : await services.mailReady();
  if (!sent) throw new AppError('mail_unavailable', 503);
}

export async function resetPassword(services: Services, token: string, password: string): Promise<void> {
  const { db, now } = services;
  // Marking the token and reading it in one statement keeps it single use under concurrency.
  const row = await db
    .update(accessTokens)
    .set({ usedAt: now() })
    .where(
      and(
        eq(accessTokens.tokenHash, await sha256Hex(token)),
        isNull(accessTokens.usedAt),
        gt(accessTokens.expiresAt, now()),
      ),
    )
    .returning({ userId: accessTokens.userId })
    .get();
  if (!row) throw new AppError('link_invalid', 410);
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(password) })
    .where(eq(users.id, row.userId));
  await db.delete(sessions).where(eq(sessions.userId, row.userId));
}
