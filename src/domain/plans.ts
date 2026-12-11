import { DAY } from '../lib/time';

export type PlanId = 'free' | 'studio' | 'agency';
export type PaidPlanId = Exclude<PlanId, 'free'>;
export type Resource = 'destinations' | 'members' | 'apiKeys' | 'events';

/** `events` counts messages created in the last 30 days. */
export const LIMITS: Record<PlanId, Record<Resource, number>> = {
  free: { destinations: 3, members: 2, apiKeys: 2, events: 1_000 },
  studio: { destinations: 20, members: 10, apiKeys: 10, events: 50_000 },
  agency: { destinations: 100, members: 50, apiKeys: 50, events: 500_000 },
};

export const RANK: Record<PlanId, number> = { free: 0, studio: 1, agency: 2 };
export const PERIOD = 365 * DAY;
export const EVENTS_WINDOW = 30 * DAY;
export const MAX_INSTALLMENTS = 12;

export const activePlan = (plan: PlanId, until: number | null, now: number): PlanId =>
  until && until > now ? plan : 'free';

/** A part must be at least the minimum and must not leave a smaller leftover. */
export function validPart(amount: number, remaining: number, minimum: number): boolean {
  if (amount === remaining) return amount > 0;
  return amount >= minimum && remaining - amount >= minimum;
}
