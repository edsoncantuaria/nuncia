import { Hono } from 'hono';
import { proofInput, redeliverInput, rescheduleInput, testInput } from '../domain/validation';
import type { AppBindings } from '../env';
import { AppError } from '../lib/errors';
import { record } from '../services/audit';
import { deliver } from '../services/delivery';
import { findDestination } from '../services/destinations';
import { createProof, revokeProofs } from '../services/proofs';
import { publishTest } from '../services/publish';
import { limit } from '../services/rate-limit';
import { redeliverMany, redeliverOne } from '../services/redeliver';
import { cancelRetry, rescheduleRetry } from '../services/retry-control';
import { deliveryDetail, timetable } from '../services/timetable';
import { allow, readBody, signedIn, type Ctx } from './http';

const throttle = (c: Ctx) => limit(c.var.services, 'send', c.var.user.workspaceId);

export const deliveryRoutes = new Hono<AppBindings>()
  .use(signedIn)
  .get('/timetable', async (c) => c.json(await timetable(c.var.services, c.var.user.workspaceId)))
  .get('/deliveries/:id', async (c) =>
    c.json(await deliveryDetail(c.var.services, c.var.user.workspaceId, c.req.param('id'))),
  )
  .post('/deliveries/test', allow('send'), async (c) => {
    await throttle(c);
    const { destinationId } = await readBody(c, testInput);
    const destination = await findDestination(c.var.services, c.var.user.workspaceId, destinationId);
    if (destination.paused) throw new AppError('destination_paused', 409);
    const { id } = await publishTest(c.var.services, destination);
    const code = await deliver(c.var.services, id);
    await record(c.var.services, c.var.user, 'test_sent', destination.name);
    return c.json({ id, code }, 201);
  })
  .post('/deliveries/redeliver', allow('send'), async (c) => {
    await throttle(c);
    const { ids } = await readBody(c, redeliverInput);
    const queued = await redeliverMany(c.var.services, c.var.user.workspaceId, ids);
    await record(c.var.services, c.var.user, 'redelivered', String(queued));
    return c.json({ queued });
  })
  .post('/deliveries/:id/redeliver', allow('send'), async (c) => {
    await throttle(c);
    const id = c.req.param('id');
    const code = await redeliverOne(c.var.services, c.var.user.workspaceId, id);
    await record(c.var.services, c.var.user, 'redelivered', id);
    return c.json({ code });
  })
  .post('/deliveries/:id/cancel', allow('send'), async (c) => {
    const id = c.req.param('id');
    await cancelRetry(c.var.services, c.var.user.workspaceId, id);
    await record(c.var.services, c.var.user, 'retry_cancelled', id);
    return c.json({ ok: true });
  })
  .post('/deliveries/:id/reschedule', allow('send'), async (c) => {
    const id = c.req.param('id');
    const { minutes } = await readBody(c, rescheduleInput);
    const nextAt = await rescheduleRetry(c.var.services, c.var.user.workspaceId, id, minutes);
    await record(c.var.services, c.var.user, 'retry_rescheduled', id);
    return c.json({ nextAt });
  })
  .post('/deliveries/:id/proofs', allow('send'), async (c) => {
    const id = c.req.param('id');
    const { ttlDays } = await readBody(c, proofInput);
    const proof = await createProof(c.var.services, c.var.user.workspaceId, id, ttlDays);
    await record(c.var.services, c.var.user, 'proof_created', id);
    return c.json(proof, 201);
  })
  .delete('/deliveries/:id/proofs', allow('send'), async (c) => {
    const id = c.req.param('id');
    await revokeProofs(c.var.services, c.var.user.workspaceId, id);
    await record(c.var.services, c.var.user, 'proof_revoked', id);
    return c.json({ ok: true });
  });
