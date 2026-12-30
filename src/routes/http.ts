import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { ZodType, ZodTypeDef } from 'zod';
import { can, type Permission } from '../domain/roles';
import type { AppBindings } from '../env';
import { AppError } from '../lib/errors';
import { SESSION_TTL, sessionUser } from '../services/auth';

export type Ctx = Context<AppBindings>;

const SESSION_COOKIE = 'nuncia_session';
const MAX_BODY = 64 * 1024;

export async function readRaw(c: Ctx, max = MAX_BODY): Promise<string> {
  const raw = await c.req.text();
  if (raw.length > max) throw new AppError('too_large', 413);
  return raw;
}

export async function readJson(c: Ctx): Promise<unknown> {
  const raw = await readRaw(c);
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new AppError('bad_json', 400);
  }
}

export async function readBody<T>(c: Ctx, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
  const parsed = schema.safeParse(await readJson(c));
  if (parsed.success) return parsed.data;
  const fields = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? 'body'), i.message]));
  throw new AppError('invalid', 400, fields);
}

/** The untouched body is what provider signatures are computed over. */
export const inboundRequest = async (c: Ctx) => ({
  raw: await readRaw(c, 4 * MAX_BODY),
  header: (name: string) => c.req.header(name) ?? '',
  query: (name: string) => c.req.query(name) ?? '',
});

/** Cloudflare's header first; then the right-most forwarded hop, the one our own proxy appended. */
export const clientIp = (c: Ctx): string =>
  c.req.header('cf-connecting-ip') ||
  c.req
    .header('x-forwarded-for')
    ?.split(',')
    .map((hop) => hop.trim())
    .filter(Boolean)
    .at(-1) ||
  'local';

export const sessionToken = (c: Ctx): string => getCookie(c, SESSION_COOKIE) ?? '';

export function setSession(c: Ctx, token: string): void {
  const secure = new URL(c.req.url).protocol === 'https:';
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure,
    path: '/',
    maxAge: SESSION_TTL / 1000,
  });
}

export const clearSession = (c: Ctx): void => {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
};

export const signedIn: MiddlewareHandler<AppBindings> = async (c, next) => {
  const token = sessionToken(c);
  const user = token ? await sessionUser(c.var.services, token) : null;
  if (!user) throw new AppError('signed_out', 401);
  c.set('user', user);
  await next();
};

/** Authorization is decided on the server from the role stored for the session user. */
export const allow =
  (permission: Permission): MiddlewareHandler<AppBindings> =>
  async (c, next) => {
    if (!can(c.var.user.role, permission)) throw new AppError('forbidden', 403);
    await next();
  };

/** Cross-site requests that change data are refused (SameSite cookies plus an Origin check). */
export const sameOrigin: MiddlewareHandler<AppBindings> = async (c, next) => {
  const origin = c.req.header('origin');
  const safe = c.req.method === 'GET' || c.req.method === 'HEAD';
  if (!safe && origin && new URL(origin).host !== c.req.header('host')) throw new AppError('bad_origin', 403);
  await next();
};
