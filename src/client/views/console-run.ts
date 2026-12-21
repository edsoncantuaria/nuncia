/** The landing console runs the product's own rules: backoff decisions and Standard Webhooks signatures. */
import { BACKOFF, decide, MAX_ATTEMPTS } from '../../domain/retry';
import { signOne } from '../../domain/signing';
import { SAMPLE_SECRET } from './sample';

export const EVENTS = ['invoice.paid', 'order.created'] as const;
export type EventType = (typeof EVENTS)[number];
export const BEHAVIOURS = ['recover', 'down', 'gone'] as const;
export type Behaviour = (typeof BEHAVIOURS)[number];

export interface Step {
  n: number;
  /** HTTP status of the attempt; 0 is a timeout. */
  code: number;
  ms: number;
  status: 'delivered' | 'retrying' | 'failed';
  /** Wait before the next attempt, in milliseconds. */
  wait: number | null;
}

const RESPONSES: Record<Behaviour, (n: number) => { code: number; ms: number }> = {
  recover: (n) => (n === 1 ? { code: 503, ms: 41 } : n === 2 ? { code: 0, ms: 10_000 } : { code: 200, ms: 186 }),
  down: () => ({ code: 503, ms: 38 }),
  gone: () => ({ code: 410, ms: 52 }),
};

/** Runs `decide` for each attempt until the delivery settles. */
export function scenario(behaviour: Behaviour): Step[] {
  const steps: Step[] = [];
  for (let n = 1; n <= MAX_ATTEMPTS; n++) {
    const { code, ms } = RESPONSES[behaviour](n);
    const outcome = decide(code, n, 0);
    steps.push({ n, code, ms, status: outcome.status, wait: outcome.nextAt });
    if (outcome.status !== 'retrying') break;
  }
  return steps;
}

export interface Signed {
  id: string;
  timestamp: number;
  body: string;
  header: string;
}

export async function signEvent(type: EventType, now = Date.now()): Promise<Signed> {
  const id = `msg_${now.toString(36).slice(-6)}`;
  const timestamp = Math.floor(now / 1000);
  const data = type === 'invoice.paid' ? { invoice: 'inv_2041', amount: 24900 } : { order: 'ord_7718', items: 3 };
  const body = JSON.stringify({ type, data });
  return { id, timestamp, body, header: await signOne(SAMPLE_SECRET, id, timestamp, body) };
}

/** What the receiver does: sign the body it got and compare with the header it was sent. */
export async function receiverAccepts(sent: Signed, tamper: boolean): Promise<boolean> {
  const received = tamper ? sent.body.replace('}}', ' }}') : sent.body;
  return (await signOne(SAMPLE_SECRET, sent.id, sent.timestamp, received)) === sent.header;
}

export function waitText(ms: number): string {
  if (ms < 60_000) return `${ms / 1000} s`;
  return ms < 3_600_000 ? `${ms / 60_000} min` : `${ms / 3_600_000} h`;
}

export { BACKOFF };
