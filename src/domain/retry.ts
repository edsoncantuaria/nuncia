import { HOUR, MINUTE, SECOND } from '../lib/time';

/** Wait after the 1st, 2nd … 6th failure. The 7th failure is final. */
export const BACKOFF = [30 * SECOND, 5 * MINUTE, 30 * MINUTE, 2 * HOUR, 5 * HOUR, 10 * HOUR];
export const MAX_ATTEMPTS = BACKOFF.length + 1;
export const TIMEOUT_MS = 10 * SECOND;

export type Outcome =
  { status: 'delivered'; nextAt: null } | { status: 'retrying'; nextAt: number } | { status: 'failed'; nextAt: null };

export const isSuccess = (code: number): boolean => code >= 200 && code < 300;

export function decide(code: number, attemptNumber: number, now: number): Outcome {
  if (isSuccess(code)) return { status: 'delivered', nextAt: null };
  const wait = BACKOFF[attemptNumber - 1];
  if (code === 410 || wait === undefined) return { status: 'failed', nextAt: null };
  return { status: 'retrying', nextAt: now + wait };
}
