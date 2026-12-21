import { Hono } from 'hono';
import { toCsv } from '../domain/csv';
import { apiKeyInput, deleteAccountInput, inviteInput, roleInput } from '../domain/validation';
import type { AppBindings } from '../env';
import { deleteWorkspace } from '../services/account';
import { createKey, listKeys, revokeKey } from '../services/api-keys';
import { listAudit, record } from '../services/audit';
import { changeRole, invite, listMembers, removeMember } from '../services/members';
import { exportRows, EXPORT_COLUMNS } from '../services/timetable';
import { allow, clearSession, readBody, signedIn } from './http';

export const accountRoutes = new Hono<AppBindings>()
  .use(signedIn)
  .get('/members', async (c) => c.json(await listMembers(c.var.services, c.var.user.workspaceId)))
  .post('/members', allow('manage'), async (c) => {
    const input = await readBody(c, inviteInput);
    const result = await invite(c.var.services, c.var.user.workspaceId, input);
    await record(c.var.services, c.var.user, 'invited', input.name);
    return c.json(result, 201);
  })
  .put('/members/:id', allow('manage'), async (c) => {
    const { role } = await readBody(c, roleInput);
    const name = await changeRole(c.var.services, c.var.user.workspaceId, c.req.param('id'), role);
    await record(c.var.services, c.var.user, 'role_changed', name);
    return c.json({ ok: true });
  })
  .delete('/members/:id', allow('manage'), async (c) => {
    const name = await removeMember(c.var.services, c.var.user.workspaceId, c.req.param('id'));
    await record(c.var.services, c.var.user, 'access_removed', name);
    return c.json({ ok: true });
  })
  .get('/keys', allow('manage'), async (c) => c.json(await listKeys(c.var.services, c.var.user.workspaceId)))
  .post('/keys', allow('manage'), async (c) => {
    const { name, scope } = await readBody(c, apiKeyInput);
    const key = await createKey(c.var.services, c.var.user.workspaceId, name, scope);
    await record(c.var.services, c.var.user, 'key_created', name);
    return c.json({ key, scope }, 201);
  })
  .delete('/keys/:id', allow('manage'), async (c) => {
    await revokeKey(c.var.services, c.var.user.workspaceId, c.req.param('id'));
    await record(c.var.services, c.var.user, 'key_revoked', c.req.param('id'));
    return c.json({ ok: true });
  })
  .get('/audit', async (c) => c.json(await listAudit(c.var.services, c.var.user.workspaceId)))
  .get('/export/:format{csv|json}', allow('send'), async (c) => {
    const rows = await exportRows(c.var.services, c.var.user.workspaceId);
    const format = c.req.param('format');
    await record(c.var.services, c.var.user, 'exported', format.toUpperCase());
    c.header('content-disposition', `attachment; filename="nuncia-attempts.${format}"`);
    if (format === 'json') return c.json(rows);
    return c.body(toCsv(rows, EXPORT_COLUMNS), 200, { 'content-type': 'text/csv; charset=utf-8' });
  })
  .delete('/account', allow('manage'), async (c) => {
    const { password } = await readBody(c, deleteAccountInput);
    await deleteWorkspace(c.var.services, c.var.user, password);
    clearSession(c);
    return c.json({ ok: true });
  });
