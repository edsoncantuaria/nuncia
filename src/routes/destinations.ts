import { Hono } from 'hono';
import { createDestinationInput, destinationInput, resolveDestinationCreate } from '../domain/validation';
import type { AppBindings } from '../env';
import { record } from '../services/audit';
import {
  createDestination,
  deleteDestination,
  findDestination,
  listDestinations,
  rotateSecret,
  setPaused,
  updateDestination,
  view,
} from '../services/destinations';
import { timetable } from '../services/timetable';
import { allow, readBody, signedIn } from './http';

export const destinationRoutes = new Hono<AppBindings>()
  .use(signedIn)
  .get('/', async (c) => {
    const { workspaceId } = c.var.user;
    const found = await listDestinations(c.var.services, workspaceId);
    const { messages, now } = await timetable(c.var.services, workspaceId);
    const recent = (id: string) =>
      messages.filter((m) => m.destinationId === id).map((m) => ({ at: m.createdAt, status: m.status }));
    return c.json({ now, destinations: found.map((d) => ({ ...view(d, now), recent: recent(d.id) })) });
  })
  .post('/', allow('manage'), async (c) => {
    const input = resolveDestinationCreate(await readBody(c, createDestinationInput));
    const created = await createDestination(c.var.services, c.var.user.workspaceId, input);
    await record(c.var.services, c.var.user, 'destination_added', input.name);
    return c.json(created, 201);
  })
  .put('/:id', allow('manage'), async (c) => {
    const input = await readBody(c, destinationInput);
    await updateDestination(c.var.services, c.var.user.workspaceId, c.req.param('id'), input);
    await record(c.var.services, c.var.user, 'destination_changed', input.name);
    return c.json({ ok: true });
  })
  .post('/:id/rotate', allow('manage'), async (c) => {
    const id = c.req.param('id');
    const secret = await rotateSecret(c.var.services, c.var.user.workspaceId, id);
    const { name } = await findDestination(c.var.services, c.var.user.workspaceId, id);
    await record(c.var.services, c.var.user, 'secret_rotated', name);
    return c.json({ secret });
  })
  .post('/:id/pause', allow('manage'), async (c) => {
    await setPaused(c.var.services, c.var.user.workspaceId, c.req.param('id'), true);
    await record(c.var.services, c.var.user, 'destination_paused', c.req.param('id'));
    return c.json({ ok: true });
  })
  .post('/:id/resume', allow('manage'), async (c) => {
    await setPaused(c.var.services, c.var.user.workspaceId, c.req.param('id'), false);
    await record(c.var.services, c.var.user, 'destination_resumed', c.req.param('id'));
    return c.json({ ok: true });
  })
  .delete('/:id', allow('manage'), async (c) => {
    const id = c.req.param('id');
    const { name } = await findDestination(c.var.services, c.var.user.workspaceId, id);
    await deleteDestination(c.var.services, c.var.user.workspaceId, id);
    await record(c.var.services, c.var.user, 'destination_deleted', name);
    return c.json({ ok: true });
  });
