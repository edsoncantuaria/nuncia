import { desc, eq } from 'drizzle-orm';
import { connectorRuns, workspaces } from '../db/schema';
import { CONNECTORS, findConnector, type Connector } from '../domain/connectors';
import type { Services } from '../env';
import { sha256Hex, unseal } from '../lib/crypto';
import { AppError, notFound } from '../lib/errors';
import { newInboundToken } from './auth';
import { publish } from './publish';

function required(id: string): Connector {
  const connector = findConnector(id);
  if (!connector) throw notFound();
  return connector;
}

export async function inboundToken(services: Services, workspaceId: string): Promise<string> {
  const row = await services.db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).get();
  if (!row) throw notFound();
  return unseal(row.inboundTokenSealed, services.env.DATA_KEY);
}

export async function resetInboundToken(services: Services, workspaceId: string): Promise<void> {
  const next = await newInboundToken(services);
  await services.db
    .update(workspaces)
    .set({ inboundTokenHash: next.hash, inboundTokenSealed: next.sealed })
    .where(eq(workspaces.id, workspaceId));
}

export async function listConnectors(services: Services, workspaceId: string) {
  const runs = await services.db
    .select()
    .from(connectorRuns)
    .where(eq(connectorRuns.workspaceId, workspaceId))
    .orderBy(desc(connectorRuns.at), desc(connectorRuns.id))
    .limit(200);
  return CONNECTORS.map(({ read: _read, ...connector }) => ({
    ...connector,
    runs: runs
      .filter((r) => r.connector === connector.id)
      .slice(0, 5)
      .map((r) => ({ at: r.at, source: r.source, deliveredTo: r.delivered, error: r.error })),
  }));
}

/** Maps a payload through the contract, publishes the event and logs the outcome. */
async function relay(
  services: Services,
  workspaceId: string,
  connector: Connector,
  payload: unknown,
  source: 'sample' | 'inbound',
) {
  const data = connector.read(payload);
  const queued = data ? await publish(services, workspaceId, { type: connector.event, data }) : [];
  await services.db.insert(connectorRuns).values({
    workspaceId,
    connector: connector.id,
    at: services.now(),
    source,
    delivered: queued.length,
    error: data ? null : 'payload_mismatch',
  });
  if (!data) throw new AppError('payload_mismatch', 400);
  return queued.map((q) => q.id);
}

export const runSample = (services: Services, workspaceId: string, id: string) => {
  const connector = required(id);
  return relay(services, workspaceId, connector, connector.sample, 'sample');
};

export async function receive(services: Services, id: string, token: string, payload: unknown) {
  const connector = required(id);
  if (connector.direction !== 'in') throw notFound();
  const row = await services.db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.inboundTokenHash, await sha256Hex(token)))
    .get();
  if (!row) throw notFound();
  return relay(services, row.id, connector, payload, 'inbound');
}
