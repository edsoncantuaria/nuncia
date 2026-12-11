import { eq } from 'drizzle-orm';
import { quotes, users, workspaces } from '../db/schema';
import type { Services, SessionUser } from '../env';
import { newId, verifyPassword } from '../lib/crypto';
import { AppError } from '../lib/errors';
import { quoteMail } from './mail/templates';

/** Foreign keys cascade from the workspace: people, destinations, log and proof links. */
export async function deleteWorkspace(services: Services, user: SessionUser, password: string): Promise<void> {
  const row = await services.db.select().from(users).where(eq(users.id, user.userId)).get();
  if (!row?.passwordHash || !(await verifyPassword(password, row.passwordHash))) {
    throw new AppError('invalid', 400, { password: 'password_wrong' });
  }
  await services.db.delete(workspaces).where(eq(workspaces.id, user.workspaceId));
}

export async function requestQuote(services: Services, quote: { name: string; email: string; what: string }) {
  const operator = services.env.OPERATOR_EMAIL;
  if (!operator) throw new AppError('mail_unavailable', 503);
  await services.db.insert(quotes).values({ id: newId('qt'), ...quote, createdAt: services.now() });
  if (!(await services.sendMail(quoteMail(operator, quote)))) throw new AppError('mail_unavailable', 503);
}
