import type { Db } from './db/client';
import type { Role } from './domain/roles';
import type { Clock } from './lib/time';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_URL: string;
  /** Seals signing secrets and inbound tokens. Required, at least 12 characters. */
  DATA_KEY: string;
  MAIL_HOST?: string;
  MAIL_PORT?: string;
  MAIL_SECURE?: string;
  MAIL_USERNAME?: string;
  MAIL_PASSWORD?: string;
  MAIL_FROM?: string;
  OPERATOR_EMAIL?: string;
  /** The one workspace allowed to use the provider credentials below. */
  CONNECTORS_WORKSPACE_ID?: string;
  /** Standard Webhooks secret (`whsec_…`) for the Pix and email inbound addresses. */
  INBOUND_SIGNING_SECRET?: string;
  STRIPE_SECRET_KEY?: string;
  /** Signing secret of the billing endpoint. */
  STRIPE_WEBHOOK_SECRET?: string;
  /** Signing secret of the connector endpoint. */
  STRIPE_CONNECTOR_WEBHOOK_SECRET?: string;
  MERCADO_PAGO_ACCESS_TOKEN?: string;
  MERCADO_PAGO_WEBHOOK_SECRET?: string;
  WHATSAPP_ACCESS_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_APP_SECRET?: string;
  WHATSAPP_VERIFY_TOKEN?: string;
  WHATSAPP_API_VERSION?: string;
  BILLING_CURRENCY?: string;
  BILLING_MIN_PART_CENTS?: string;
  PLAN_STUDIO_PRICE_CENTS?: string;
  PLAN_AGENCY_PRICE_CENTS?: string;
  /** Optional wider ceilings for the rate limits, named after each bucket. */
  RATE_LOGIN_MAX?: string;
  RATE_REGISTER_MAX?: string;
  RATE_RECOVER_MAX?: string;
  RATE_RESET_MAX?: string;
  RATE_QUOTE_MAX?: string;
  RATE_INBOUND_MAX?: string;
  RATE_PUBLISH_MAX?: string;
  RATE_SEND_MAX?: string;
  RATE_PROOF_MAX?: string;
  RATE_MODULE_MAX?: string;
  /** Local development and tests only: lets destinations point at http://127.0.0.1. */
  ALLOW_INSECURE_DESTINATIONS?: string;
}

export interface SessionUser {
  userId: string;
  workspaceId: string;
  workspace: string;
  demo: boolean;
  name: string;
  email: string;
  role: Role;
}

/** Everything a use case needs from the outside world; tests replace the clock, the network and the mail. */
export interface Services {
  db: Db;
  env: Env;
  now: Clock;
  fetch: typeof fetch;
  sendMail: (mail: Mail) => Promise<boolean>;
  /** Whether the mail server accepts a session right now. */
  mailReady: () => Promise<boolean>;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface AppBindings {
  Bindings: Env;
  Variables: { services: Services; user: SessionUser };
}
