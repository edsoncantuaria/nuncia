import type { PaidPlanId } from '../../domain/plans';
import type { Env } from '../../env';

export type Provider = 'stripe' | 'mercado-pago';

export interface BillingConfig {
  enabled: boolean;
  currency: string;
  minPartCents: number;
  providers: Provider[];
  prices: Partial<Record<PaidPlanId, number>>;
}

const cents = (value: string | undefined): number | undefined => {
  const amount = Number(value);
  return Number.isInteger(amount) && amount > 0 ? amount : undefined;
};

/** A provider counts only with its webhook secret: without it a payment would never be confirmed. */
export function billingConfig(env: Env): BillingConfig {
  const providers: Provider[] = [];
  if (env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET) providers.push('stripe');
  if (env.MERCADO_PAGO_ACCESS_TOKEN && env.MERCADO_PAGO_WEBHOOK_SECRET) providers.push('mercado-pago');
  const prices: BillingConfig['prices'] = {};
  const studio = cents(env.PLAN_STUDIO_PRICE_CENTS);
  const agency = cents(env.PLAN_AGENCY_PRICE_CENTS);
  if (studio) prices.studio = studio;
  if (agency) prices.agency = agency;
  return {
    enabled: providers.length > 0 && Object.keys(prices).length > 0,
    currency: (env.BILLING_CURRENCY || 'brl').toLowerCase(),
    minPartCents: cents(env.BILLING_MIN_PART_CENTS) ?? 500,
    providers,
    prices,
  };
}
