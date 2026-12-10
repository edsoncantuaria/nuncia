import { Hono } from 'hono';
import { loginInput, recoverInput, registerInput, resetInput } from '../domain/validation';
import type { AppBindings } from '../env';
import { requestReset, resetPassword } from '../services/access-links';
import { login, logout, register } from '../services/auth';
import { limit } from '../services/rate-limit';
import { clearSession, clientIp, readBody, sessionToken, setSession, signedIn } from './http';

export const authRoutes = new Hono<AppBindings>()
  .post('/register', async (c) => {
    await limit(c.var.services, 'register', clientIp(c));
    setSession(c, await register(c.var.services, await readBody(c, registerInput)));
    return c.json({ ok: true }, 201);
  })
  .post('/login', async (c) => {
    const input = await readBody(c, loginInput);
    await limit(c.var.services, 'login', `${clientIp(c)}:${input.email}`);
    setSession(c, await login(c.var.services, input));
    return c.json({ ok: true });
  })
  .post('/logout', async (c) => {
    await logout(c.var.services, sessionToken(c));
    clearSession(c);
    return c.json({ ok: true });
  })
  .post('/recover', async (c) => {
    await limit(c.var.services, 'recover', clientIp(c));
    const input = await readBody(c, recoverInput);
    await requestReset(c.var.services, input.email, input.lang);
    return c.json({ ok: true });
  })
  .post('/reset', async (c) => {
    await limit(c.var.services, 'reset', clientIp(c));
    const input = await readBody(c, resetInput);
    await resetPassword(c.var.services, input.token, input.password);
    return c.json({ ok: true });
  })
  .get('/session', signedIn, (c) => {
    const { name, email, role, workspace, demo } = c.var.user;
    return c.json({ name, email, role, workspace, demo });
  });
