import { Hono } from 'hono';
import type { AppBindings, Services, Env } from './env';
import { AppError } from './lib/errors';
import { accountRoutes } from './routes/account';
import { authRoutes } from './routes/auth';
import { billingRoutes } from './routes/billing';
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

const SERVER_PATHS = /^\/(api|v1|in|billing)\//;

/** A deployment without its key or address must fail loudly, never seal secrets with a weak key. */
const configured = (env: Env) => (env.DATA_KEY?.length ?? 0) >= 12 && Boolean(env.APP_URL);

export function createApp(servicesFor: (env: Env) => Services) {
  const app = new Hono<AppBindings>();

  app.use(async (c, next) => {
    c.set('services', servicesFor(c.env));
    if (SERVER_PATHS.test(c.req.path) && !configured(c.env)) {
      console.error('DATA_KEY (12+ characters) and APP_URL must be set');
      c.res = c.json({ error: 'not_configured' }, 503);
    } else {
      await next();
    }
    const response = new Response(c.res.body, c.res);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(name, value);
    if (SERVER_PATHS.test(c.req.path)) response.headers.set('cache-control', 'no-store');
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
  app.route('/api/billing', billingRoutes);
  app.route('/api/destinations', destinationRoutes);
  app.route('/api/connectors', connectorRoutes);
  app.route('/api', deliveryRoutes);
  app.route('/api', accountRoutes);
  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));
  app.route('/', pageRoutes);
  return app;
}
