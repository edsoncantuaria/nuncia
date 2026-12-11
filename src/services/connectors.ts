import { desc, eq } from 'drizzle-orm';
import { connectorRuns, workspaces } from '../db/schema';
import { CONNECTORS, findConnector, type Connector } from '../domain/connectors';
import type { Env, Services } from '../env';
import { sha256Hex, timingSafeEqual, unseal } from '../lib/crypto';
import { AppError, notFound } from '../lib/errors';
import { newInboundToken } from './auth';
import { inboundEvents, verifyInbound, type InboundRequest } from './inbound';
import { publish, type Event } from './publish';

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

/**
 * Provider credentials belong to the deployment, so only the workspace the operator named in
 * `CONNECTORS_WORKSPACE_ID` may use them.
 */
export function assertConnectorWorkspace(services: Services, workspaceId: string): void {
  const owner = services.env.CONNECTORS_WORKSPACE_ID;
  if (!owner) throw new AppError('connector_not_configured', 503);
  if (owner !== workspaceId) throw new AppError('forbidden', 403);
}

const SECRETS: Record<string, (keyof Env)[]> = {
  whatsapp: ['WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'],
  'mercado-pago': ['MERCADO_PAGO_ACCESS_TOKEN', 'MERCADO_PAGO_WEBHOOK_SECRET'],
  stripe: ['STRIPE_SECRET_KEY', 'STRIPE_CONNECTOR_WEBHOOK_SECRET'],
  pix: ['INBOUND_SIGNING_SECRET'],
  email: ['INBOUND_SIGNING_SECRET'],
};

/** Names of the server settings still missing before this workspace can receive. */
function missing(env: Env, workspaceId: string, id: string): string[] {
  const names: string[] = (SECRETS[id] ?? []).filter((name) => !env[name]);
  if (SECRETS[id] && env.CONNECTORS_WORKSPACE_ID !== workspaceId) names.unshift('CONNECTORS_WORKSPACE_ID');
  return names;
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
    missing: missing(services.env, workspaceId, connector.id),
    runs: runs
      .filter((r) => r.connector === connector.id)
      .slice(0, 5)
      .map((r) => ({ at: r.at, source: r.source, deliveredTo: r.delivered, error: r.error })),
  }));
}

/** Publishes what the contract found and logs the outcome. `null` events: payload outside it. */
async function relay(
  services: Services,
  workspaceId: string,
  connector: Connector,
  events: Event[] | null,
  source: 'sample' | 'inbound',
) {
  const queued = [];
  for (const event of events ?? []) queued.push(...(await publish(services, workspaceId, event)));
  await services.db.insert(connectorRuns).values({
    workspaceId,
    connector: connector.id,
    at: services.now(),
    source,
    delivered: queued.length,
    error: events ? null : 'payload_mismatch',
  });
  if (!events) throw new AppError('payload_mismatch', 400);
  return queued.filter((q) => !q.duplicate).map((q) => q.id);
}

/** A test run of the contract: the event is marked `test` so no receiver takes it for real. */
export function runSample(services: Services, workspaceId: string, id: string) {
  const connector = required(id);
  const data = connector.read(connector.sample);
  const events = data ? [{ type: connector.event, data: { ...data, test: true } }] : null;
  return relay(services, workspaceId, connector, events, 'sample');
}

async function workspaceOfToken(services: Services, token: string): Promise<string> {
  const row = await services.db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.inboundTokenHash, await sha256Hex(token)))
    .get();
  if (!row) throw notFound();
  return row.id;
}

/** The address token picks the workspace; the provider signature is what authenticates. */
export async function receive(services: Services, id: string, token: string, request: InboundRequest) {
  const connector = required(id);
  if (connector.direction !== 'in') throw notFound();
  const workspaceId = await workspaceOfToken(services, token);
  assertConnectorWorkspace(services, workspaceId);
  await verifyInbound(services, connector, request);
  let payload: unknown;
  try {
    payload = JSON.parse(request.raw) as unknown;
  } catch {
    throw new AppError('bad_json', 400);
  }
  return relay(services, workspaceId, connector, await inboundEvents(services, connector, payload), 'inbound');
}

/** Meta's subscription handshake: echo the challenge when the verify token matches. */
export async function handshake(services: Services, token: string, query: (name: string) => string) {
  assertConnectorWorkspace(services, await workspaceOfToken(services, token));
  const expected = services.env.WHATSAPP_VERIFY_TOKEN;
  if (!expected) throw new AppError('connector_not_configured', 503);
  if (query('hub.mode') !== 'subscribe' || !timingSafeEqual(query('hub.verify_token'), expected)) {
    throw new AppError('forbidden', 403);
  }
  return query('hub.challenge');
}
