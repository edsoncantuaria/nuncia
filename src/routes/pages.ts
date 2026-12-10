/** Static pages come from the assets binding; pages of the app require a session first. */
import { Hono } from 'hono';
import type { AppBindings } from '../env';
import { sessionUser } from '../services/auth';
import { sessionToken } from './http';

const PRIVATE = ['/timetable', '/destinations', '/connectors', '/account'];

export const pageRoutes = new Hono<AppBindings>().get('*', async (c) => {
  const path = new URL(c.req.url).pathname.replace(/\.html$/, '');
  if (PRIVATE.includes(path)) {
    const token = sessionToken(c);
    if (!token || !(await sessionUser(c.var.services, token))) return c.redirect('/signin');
  }
  return c.env.ASSETS.fetch(c.req.raw);
});
