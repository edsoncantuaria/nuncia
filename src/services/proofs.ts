/** Public, read-only evidence of one message: attempts, headers and a digest. Never payload or secret. */
import { and, eq, gt, isNull } from 'drizzle-orm';
import { attempts, destinations, messages, proofs, workspaces } from '../db/schema';
import type { Services } from '../env';
import { randomToken, sha256Hex } from '../lib/crypto';
import { notFound } from '../lib/errors';
import { DAY } from '../lib/time';
import { findMessage } from './timetable';

export async function createProof(services: Services, workspaceId: string, messageId: string, ttlDays: number) {
  await findMessage(services, workspaceId, messageId);
  const token = randomToken(24);
  const expiresAt = services.now() + ttlDays * DAY;
  await services.db.insert(proofs).values({ tokenHash: await sha256Hex(token), workspaceId, messageId, expiresAt });
  return { url: `${services.env.APP_URL}/proof#${token}`, expiresAt };
}

export async function revokeProofs(services: Services, workspaceId: string, messageId: string): Promise<void> {
  await services.db
    .update(proofs)
    .set({ revokedAt: services.now() })
    .where(and(eq(proofs.messageId, messageId), eq(proofs.workspaceId, workspaceId), isNull(proofs.revokedAt)));
}

export async function readProof(services: Services, token: string) {
  const row = await services.db
    .select({ proof: proofs, message: messages, destination: destinations, workspace: workspaces })
    .from(proofs)
    .innerJoin(messages, eq(messages.id, proofs.messageId))
    .innerJoin(destinations, eq(destinations.id, messages.destinationId))
    .innerJoin(workspaces, eq(workspaces.id, proofs.workspaceId))
    .where(
      and(eq(proofs.tokenHash, await sha256Hex(token)), isNull(proofs.revokedAt), gt(proofs.expiresAt, services.now())),
    )
    .get();
  if (!row) throw notFound();
  const { message, destination, proof, workspace } = row;
  const tries = await services.db.select().from(attempts).where(eq(attempts.messageId, message.id)).orderBy(attempts.n);
  const last = tries.at(-1);
  return {
    id: message.id,
    type: message.type,
    status: message.status,
    nextAt: message.status === 'retrying' ? message.nextAt : null,
    createdAt: message.createdAt,
    demo: workspace.demo,
    expiresAt: proof.expiresAt,
    destination: { name: destination.name, url: destination.url },
    attempts: tries.map((a) => ({ at: a.at, code: a.code, ms: a.durationMs })),
    digest: await sha256Hex(message.body),
    signed: last ? { timestamp: Math.floor(last.at / 1000), signature: last.signature } : null,
  };
}
