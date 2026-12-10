import { Hono } from 'hono';
import type { AppBindings, Services, Env } from './env';
import { AppError } from './lib/errors';
import { accountRoutes } from './routes/account';
import { authRoutes } from './routes/auth';
import { connectorRoutes } from './routes/connectors';
import { deliveryRoutes } from './routes/deliveries';
import { destinationRoutes } from './routes/destinations';
import { sameOrigin } from './routes/http';
import { pageRoutes } from './routes/pages';
import { publicRoutes } from './routes/public';

const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

export function createApp(servicesFor: (env: Env) => Services) {
  const app = new Hono<AppBindings>();

  app.use(async (c, next) => {
    c.set('services', servicesFor(c.env));
    await next();
    const response = new Response(c.res.body, c.res);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(name, value);
    if (/^\/(api|v1|in)\//.test(c.req.path)) response.headers.set('cache-control', 'no-store');
    c.res = undefined;
    c.res = response;
  });

  app.onError((error, c) => {
    if (error instanceof AppError) return c.json({ error: error.code, fields: error.fields }, error.status);
    console.error('unexpected error', error);
    return c.json({ error: 'unexpected' }, 500);
  });

  app.use('/api/*', sameOrigin);
  app.route('/', publicRoutes);
  app.route('/api/auth', authRoutes);
  app.route('/api/destinations', destinationRoutes);
  app.route('/api/connectors', connectorRoutes);
  app.route('/api', deliveryRoutes);
  app.route('/api', accountRoutes);
  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));
  app.route('/', pageRoutes);
  return app;
}
