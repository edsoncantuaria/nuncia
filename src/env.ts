import type { Db } from './db/client';
import type { Role } from './domain/roles';
import type { Clock } from './lib/time';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_URL: string;
  /** Seals signing secrets and inbound tokens. Required. */
  DATA_KEY: string;
  MAIL_HOST?: string;
  MAIL_PORT?: string;
  MAIL_SECURE?: string;
  MAIL_USERNAME?: string;
  MAIL_PASSWORD?: string;
  MAIL_FROM?: string;
  OPERATOR_EMAIL?: string;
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
