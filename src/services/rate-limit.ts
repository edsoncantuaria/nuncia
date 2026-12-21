import { sql } from 'drizzle-orm';
import { rateLimits } from '../db/schema';
import type { Env } from '../env';
import type { Services } from '../env';
import { AppError } from '../lib/errors';
import { HOUR, MINUTE } from '../lib/time';

export type Bucket =
  'login' | 'register' | 'recover' | 'reset' | 'quote' | 'inbound' | 'publish' | 'send' | 'proof' | 'module';

interface Limit {
  max: number;
  window: number;
}

/** Fixed windows per identity: IP for public doors, workspace for sending, email for login. */
const BASE: Record<Bucket, Limit> = {
  login: { max: 8, window: 15 * MINUTE },
  register: { max: 10, window: HOUR },
  recover: { max: 5, window: HOUR },
  reset: { max: 10, window: HOUR },
  quote: { max: 5, window: HOUR },
  inbound: { max: 60, window: MINUTE },
  publish: { max: 120, window: MINUTE },
  send: { max: 30, window: MINUTE },
  proof: { max: 60, window: MINUTE },
  module: { max: 120, window: MINUTE },
};

/** Optional per-bucket ceilings, so an operator can widen a door without code changes. */
const OVERRIDE_KEYS: Record<Bucket, keyof Env | undefined> = {
  login: 'RATE_LOGIN_MAX',
  register: 'RATE_REGISTER_MAX',
  recover: 'RATE_RECOVER_MAX',
  reset: 'RATE_RESET_MAX',
  quote: 'RATE_QUOTE_MAX',
  inbound: 'RATE_INBOUND_MAX',
  publish: 'RATE_PUBLISH_MAX',
  send: 'RATE_SEND_MAX',
  proof: 'RATE_PROOF_MAX',
  module: 'RATE_MODULE_MAX',
};

export function limits(env: Env, bucket: Bucket): Limit {
  const name = OVERRIDE_KEYS[bucket];
  const raw = name ? env[name] : undefined;
  const max = Number(raw);
  return Number.isFinite(max) && max > 0 ? { ...BASE[bucket], max } : BASE[bucket];
}

/** Fixed window counter, incremented in a single statement so parallel requests cannot slip through. */
export async function limit(services: Services, bucket: Bucket, subject: string): Promise<void> {
  const { max, window } = limits(services.env, bucket);
  const now = services.now();
  const expired = sql`${rateLimits.windowStart} <= ${now - window}`;
  const row = await services.db
    .insert(rateLimits)
    .values({ key: `${bucket}:${subject}`, count: 1, windowStart: now })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${expired} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        windowStart: sql`CASE WHEN ${expired} THEN ${now} ELSE ${rateLimits.windowStart} END`,
      },
    })
    .returning({ count: rateLimits.count })
    .get();
  if (row.count > max) throw new AppError('too_many_requests', 429);
}
