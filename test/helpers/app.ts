/** The real app over an in-memory D1 with the real migrations; clock, network and mail are doubles. */
import { readdirSync, readFileSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { createApp } from '../../src/app';
import { getDb } from '../../src/db/client';
import type { Env, Mail, Services } from '../../src/env';

const DIR = new URL('../../migrations/', import.meta.url);
const STATEMENTS = readdirSync(DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .flatMap((f) => readFileSync(new URL(f, DIR), 'utf8').split('--> statement-breakpoint'));

export const ORIGIN = 'http://nuncia.test';
export const START = Date.UTC(2026, 11, 10, 12, 0, 0);

export interface Received {
  url: string;
  headers: Record<string, string>;
  body: string;
}

export async function createWorld(env: Partial<Env> = {}) {
  const mf = new Miniflare({
    modules: true,
    script: 'export default { fetch() { return new Response("ok"); } }',
    d1Databases: { DB: crypto.randomUUID() },
  });
  const d1 = (await mf.getD1Database('DB')) as unknown as D1Database;
  for (const statement of STATEMENTS) if (statement.trim()) await d1.prepare(statement).run();

  const world = {
    time: START,
    /** What the destinations answer, consumed in order; 200 when empty. */
    answers: [] as number[],
    received: [] as Received[],
    mails: [] as Mail[],
    mailUp: true,
    background: [] as Promise<unknown>[],
  };
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    world.received.push({ url: String(input), headers, body: String(init?.body) });
    const status = world.answers.shift() ?? 200;
    return new Response(status < 300 ? '{"received":true}' : 'unavailable', { status });
  }) as typeof fetch;

  const bindings = {
    DB: d1,
    APP_URL: ORIGIN,
    DATA_KEY: 'test-data-key',
    MAIL_HOST: 'mail.test',
    MAIL_FROM: 'nuncia@nuncia.test',
    ASSETS: { fetch: async () => new Response('asset') },
    ...env,
  } as unknown as Env;
  const services: Services = {
    db: getDb(d1),
    env: bindings,
    now: () => world.time,
    fetch: fakeFetch,
    sendMail: async (mail) => {
      if (!world.mailUp) return false;
      world.mails.push(mail);
      return true;
    },
    mailReady: async () => world.mailUp,
  };
  const app = createApp(() => services);
  const execution = {
    waitUntil: (promise: Promise<unknown>) => world.background.push(promise),
    passThroughOnException: () => undefined,
    props: {},
  };

  const request = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(
      `${ORIGIN}${path}`,
      {
        method,
        headers: { 'content-type': 'application/json', ...headers },
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      },
      bindings,
      execution,
    );

  return Object.assign(world, { services, request, close: () => mf.dispose() });
}

export type World = Awaited<ReturnType<typeof createWorld>>;

/** A signed-in browser: keeps the session cookie between calls. */
export async function signUp(world: World, email = 'ana@studio.test') {
  const response = await world.request('POST', '/api/auth/register', {
    name: 'Ana Ribeiro',
    email,
    password: 'a-long-password',
  });
  return client(world, (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '');
}

export function client(world: World, cookie: string) {
  const call = async <T = Record<string, never>>(method: string, path: string, body?: unknown) => {
    const response = await world.request(method, path, body, { cookie });
    const text = await response.text();
    return {
      status: response.status,
      body: (text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text) as T,
    };
  };
  const destination = async (types = ['order.created'], url = 'https://hooks.example.com/in') => {
    const created = await call<{ id: string; secret: string }>('POST', '/api/destinations', {
      name: 'Orders',
      url,
      types,
    });
    return created.body;
  };
  return { cookie, call, destination };
}
