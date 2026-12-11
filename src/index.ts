import { connect } from 'cloudflare:sockets';
import { createApp } from './app';
import { getDb } from './db/client';
import type { Env, Services } from './env';
import { systemClock } from './lib/time';
import { deliverDue } from './services/delivery';
import { mailProbe, mailer } from './services/mail/mailer';

function services(env: Env): Services {
  return {
    db: getDb(env.DB),
    env,
    now: systemClock,
    fetch: (input, init) => fetch(input, init),
    sendMail: mailer(env, connect),
    mailReady: mailProbe(env, connect),
  };
}

const app = createApp(services);

export default {
  fetch: app.fetch,
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(deliverDue(services(env)));
  },
} satisfies ExportedHandler<Env>;
