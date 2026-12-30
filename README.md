<a id="readme-top"></a>

<div align="center">

<img src="public/favicon.svg" alt="Nuncia logo" width="160">

# Nuncia

**Signed webhooks, retried and on record.**

Every attempt, signature and retry kept — so you can _show_ what arrived, what failed and when it goes out again, instead of searching a log.

For developers and small agencies who have to prove deliveries to clients.

[Quickstart](#quickstart) · [What it is](#what-it-is) · [Install](#install) · [Tests](#how-to-test) · [License](#license)

English · [Português](README.pt-BR.md) · [Español](README.es.md)

![CI](https://github.com/edsoncantuaria/nuncia/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-blue)

</div>

> [!IMPORTANT]
> This repository is a product for **self-hosting**, not a hosted service. It calls Mercado Pago, Stripe and the WhatsApp Cloud API with **your** credentials; no partnership or certification is implied. Without a credential, the feature that needs it refuses with an explicit error.

## What it is

Nuncia receives events from your system through a small publish API, signs each delivery following [Standard Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`), and keeps **every attempt on record**: the delivery log lists each one with its status code, latency and signature, the next retry is scheduled (and can be moved or cancelled by a person), and a time grid shows the same deliveries drawn against real time.

The workflow it serves is the "did your system receive it?" conversation: open the attempt, show the signed request and the response it got, redeliver with the same `webhook-id`, and hand the client a **public proof link** that expires.

### What it is not

- Not a SaaS: you deploy your own Worker; no accounts are created outside your D1 database.
- Not a gateway: it delivers HTTP POST only, and stores only what it needs to sign and retry.
- Not a certified integration: Mercado Pago, Stripe and WhatsApp use the providers' public APIs; Pix and e-mail accept requests signed in the Standard Webhooks format; Google Sheets and n8n are outbound destinations.
- Billing is optional: with no provider and price configured there are no plan limits and no checkout.

## Quickstart

```bash
npm ci
cp .dev.vars.example .dev.vars   # set DATA_KEY (12+ characters) and APP_URL=http://127.0.0.1:8787
npm run db:migrate:local
npm run dev                      # http://127.0.0.1:8787, register on first use
```

Optional, explicit and local only: `npm run seed:demo` fills an example workspace and prints a random password once (or uses `SEED_PASSWORD`).

Send your first event:

```bash
curl -X POST http://127.0.0.1:8787/v1/events \
  -H "authorization: Bearer $NUNCIA_API_KEY" -H 'content-type: application/json' \
  -d '{"type":"order.created","data":{"order_id":"ord_1"},"idempotencyKey":"ord_1"}'
```

Expected answer: `{"messages":[{"id":"msg_…","duplicate":false}]}` and `202 Accepted` — then the attempt appears in the deliveries log, signed, within a minute.

### Ecosystem catalog, v1 envelope and dual mode

Nuncia operates in two modes:

- **Standalone mode** — full product on its own (browser session, timetable, destinations, connectors, public proofs, roles, audit log and billing), with generic `{type, data, idempotencyKey?}` webhooks delivered as `{type, timestamp, data}`.
- **Coupled mode (ecosystem)** — routes the 18-event v1 catalog with full envelope validation, justified destination templates and the scoped module API so a host shell (such as Ostiva) can list, inspect, redeliver and cancel ecosystem deliveries without a separate Nuncia login.

Events in the 18-event ecosystem catalog (`lead.criado`, `lead.ganho`, `lead.perdido`, `conversa.transferida`, `conversa.resolvida`, `proposta.enviada`, `proposta.aceita`, `proposta.recusada`, `cobranca.criada`, `cobranca.paga`, `cobranca.vencida`, `pedido.criado`, `pedido.cancelado`, `tarefa.concluida`, `fatura.emitida`, `fatura.paga`, `reserva.criada`, `reserva.cancelada`) require a complete v1 envelope on `POST /v1/events` (`id`, `type`, `version: 1`, `occurred_at`, `source`, `environment`, `tenant_ref`, `idempotency_key`, `data`, plus optional `correlation_id`, `causation_id`, `links.status_callback`) and are delivered with the full envelope as the signed body. Events outside the catalog remain accepted in the legacy `{type, data, idempotencyKey?}` format and are delivered as `{type, timestamp, data}`. Discovery contract: `GET /.well-known/ecossistema.json`.

**Destination templates (real flows only):**

| Template | Real cross-product flow                                          | Subscribed events                                                       |
| -------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ostiva` | Closes `lead.ganho` and receives updates back on the deal thread | `proposta.aceita`, `cobranca.paga`, `pedido.criado`, `tarefa.concluida` |
| `tovena` | Qualifies and follows up leads                                   | `lead.criado`, `lead.ganho`                                             |
| `edrin`  | Turns a won lead into a proposal                                 | `lead.ganho`                                                            |
| `nulva`  | Bills accepted proposals, orders and issued invoices             | `proposta.aceita`, `pedido.criado`, `fatura.emitida`                    |

Other apps connect strictly through the catalog and v1 envelope with no invented templates — a new template is added only when there is a real flow between two products.

**API key scopes and module API (coupled shell):**

API keys created in `/account` (`POST /api/keys`) carry a `scope`:

- `publish` (default, also applied to existing keys) — `POST /v1/events` and `POST /v1/whatsapp/messages`.
- `module` — operates ecosystem deliveries of the key's workspace without a browser session. Using a key with the wrong scope returns `403` (`scope_forbidden`); an invalid or revoked key returns `401` (`bad_api_key`).

| Endpoint                                   | Scope    | Purpose                                                                                        |
| ------------------------------------------ | -------- | ---------------------------------------------------------------------------------------------- |
| `GET /v1/module/deliveries`                | `module` | Lists recent ecosystem deliveries of the workspace (`?status=` and `?type=` validated filters) |
| `GET /v1/module/deliveries/:id`            | `module` | Delivery detail with envelope, destination and attempts (`404` outside workspace)              |
| `POST /v1/module/deliveries/:id/redeliver` | `module` | Manual redelivery reusing the delivery service; records an audit entry for the module key      |
| `POST /v1/module/deliveries/:id/cancel`    | `module` | Cancels a scheduled retry (`409 not_scheduled` otherwise); records an audit entry              |

```bash
curl "http://localhost:8787/v1/module/deliveries?status=failed&type=lead.ganho" \
  -H "authorization: Bearer $NUNCIA_MODULE_KEY"
```

## Features

| You can                                                                                                   | Where to check it                                                          |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| List every delivery with its attempts, and draw the last 24 h on a time grid with the next retry dashed   | `/timetable` · `test/integration/delivery.test.ts`                         |
| Move or cancel a scheduled retry; a cancelled message can still be redelivered by hand                    | drawer · `e2e/ops-journey.spec.ts`                                         |
| Open an attempt: signed request, response headers and body, latency                                       | drawer · `test/integration/delivery.test.ts`                               |
| Retry automatically: +30 s, +5 min, +30 min, +2 h, +5 h, +10 h; 7th failure is final; `410` stops at once | `src/domain/retry.ts` · `test/integration/delivery.test.ts`                |
| Redeliver one delivery or a confirmed batch, keeping the original `webhook-id`                            | drawer · `e2e/journey.spec.ts`                                             |
| Rotate a signing secret with a 24 h window that carries both signatures                                   | `/destinations` · `test/integration/delivery.test.ts`                      |
| Publish events with an API key and idempotency keys                                                       | `POST /v1/events` · `test/integration/delivery.test.ts`                    |
| Route ecosystem v1 catalog envelopes, sibling templates and discovery contract                            | `GET /.well-known/ecossistema.json` · `test/integration/ecosystem.test.ts` |
| Share a public, expiring proof link of one delivery (1/7/30 days)                                         | drawer · `test/integration/sharing.test.ts`                                |
| Invite operators and viewers; roles are enforced server-side                                              | `/account` · `test/integration/auth.test.ts`                               |
| Export attempts as CSV or JSON; audit trail; delete the whole workspace                                   | `/account` · `test/integration/auth.test.ts`                               |
| Receive signed Mercado Pago, Stripe and WhatsApp webhooks and send WhatsApp messages                      | `/connectors` · `test/integration/connectors.test.ts`                      |
| Sell yearly plans by card (2 to 12 instalments, part now and the rest later), with limits per plan        | `/account` · `test/integration/billing.test.ts`                            |
| Cancel an unpaid order, read the receipt of a paid one; a refund takes the plan back                      | `/account` · `test/integration/billing.test.ts`                            |

## What it validates

| Input / rule                                                                                      | Server (authority)                                 | Client (convenience)           | Test                                                       |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------ | ---------------------------------------------------------- |
| Registration: name ≥ 2, valid email, password ≥ 12                                                | `src/domain/validation.ts`                         | inline field errors            | `test/integration/auth.test.ts`, `e2e/auth.spec.ts`        |
| Duplicate email answers `409 email_taken`                                                         | `src/services/auth.ts`                             | field error on the form        | `test/integration/auth.test.ts`                            |
| Login compares against a decoy hash so timing does not reveal accounts                            | `src/services/auth.ts`                             | toast message                  | `test/integration/auth.test.ts`                            |
| Password recovery: single-use token, 30 min, all sessions revoked, same answer for unknown emails | `src/services/access-links.ts`                     | reset form reads the fragment  | `test/integration/auth.test.ts`, `e2e/auth.spec.ts`        |
| Destination URL must be a **public https** address (SSRF guard); ≥ 1 event type                   | `src/domain/url-guard.ts`                          | inline error before sending    | `test/integration/delivery.test.ts`, `e2e/auth.spec.ts`    |
| Event `type` matches `noun.verb` (≤ 3 segments), body ≤ 2 kB kept                                 | `src/domain/validation.ts`, `src/services/send.ts` | type suggestions               | `test/unit/domain.test.ts`                                 |
| Idempotency key drops duplicates per destination (`UNIQUE` index)                                 | `src/services/publish.ts`                          | —                              | `test/integration/delivery.test.ts`                        |
| A due message is leased before sending, so parallel sweeps never double-send                      | `src/services/delivery.ts`                         | —                              | `test/integration/delivery.test.ts`                        |
| Redelivery keeps the same `webhook-id`; paused destinations refuse it                             | `src/services/redeliver.ts`                        | confirm modal with exact count | `test/integration/delivery.test.ts`, `e2e/journey.spec.ts` |
| Proof links are single-token, expiring (1/7/30 days) and revocable                                | `src/services/proofs.ts`                           | —                              | `test/integration/sharing.test.ts`                         |
| Roles: viewer reads, operator sends, owner manages; server checks every route                     | `src/domain/roles.ts`                              | hides unavailable actions      | `test/integration/auth.test.ts`                            |
| Same-origin check on session APIs; rate limit on register, login, recovery, send, publish, proof  | `src/routes/http.ts`, `src/services/rate-limit.ts` | —                              | `test/integration/auth.test.ts`                            |
| Workspace deletion requires the word `DELETE` **and** the password                                | `src/services/account.ts`                          | danger modal                   | `test/integration/auth.test.ts`                            |

## Screenshots

|                                                            |                                                                |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| ![Deliveries at 1440](docs/screenshots/timetable-1440.png) | ![Delivery drawer](docs/screenshots/timetable-detail-1440.png) |
| Deliveries: every attempt on a time grid and in a log      | The drawer: signed request, response, redeliver, proof         |
| ![Deliveries at 390](docs/screenshots/timetable-390.png)   | ![Destinations](docs/screenshots/destinations-1440.png)        |
| Mobile: time flows down                                    | Destinations and the rotation window                           |
| ![Connectors](docs/screenshots/connectors-1440.png)        | ![Proof](docs/screenshots/proof-1440.png)                      |
| Connector contracts                                        | Public proof link                                              |

The kit comes from `npm run screenshots` (writes `capturas/<screen>-<width>.png` at 390, 768, 1366 and 1440) and `npm run preview` (writes `docs/assets/preview.gif` from the same flow). `public/og.png` is the social preview. The images this README references are committed under `docs/screenshots/`; the full `capturas/` set stays local.

## Requirements

- Node.js ≥ 22.18 (tested with 22.x) and npm
- For e2e: the Chromium that `npx playwright install chromium` provides
- Any machine that runs `wrangler dev` (Linux, macOS, Windows/WSL)

## Install

```bash
git clone https://github.com/edsoncantuaria/nuncia.git
cd nuncia
npm ci
```

## Configuration

Every setting is an environment variable: `.dev.vars` locally, `wrangler secret put NAME` in production. `.dev.vars.example` lists the names.

### Required

| Variable   | What it is                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| `DATA_KEY` | Seals signing secrets. `openssl rand -base64 32`. At least 12 characters; keep it, it cannot be rebuilt |
| `APP_URL`  | Public address, used in e-mail links, inbound addresses and checkout returns                            |

Without them every API answers `503 not_configured`.

### E-mail (recovery, invitations, quote requests)

| Variable                         | What it is                                                                                |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| `MAIL_HOST`, `MAIL_PORT`         | SMTP submission server from your mail provider (587 by default; 25 is blocked on Workers) |
| `MAIL_SECURE`                    | `starttls` (default), `tls` (port 465) or `none` (local doubles only)                     |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | SMTP credentials; with Gmail, an app password                                             |
| `MAIL_FROM`                      | Sender address allowed by that account                                                    |
| `OPERATOR_EMAIL`                 | Receives the quote requests from the landing page                                         |

If mail is missing or the server refuses, recovery, invitations and quote requests answer `503 mail_unavailable`. A token is never returned to the browser.

### Connectors

Provider credentials belong to the deployment, so **one** workspace may use them: set `CONNECTORS_WORKSPACE_ID`. Register your account, open Connectors, open any inbound contract: the dialog shows the missing names and your workspace id, plus the inbound address `APP_URL/in/<connector>/<token>`. A request needs both the address and a valid provider signature.

| Connector    | Variables and where to get them                                                                                                                                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stripe       | `STRIPE_SECRET_KEY` (Developers → API keys). Add a webhook endpoint with the inbound address and the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`; its signing secret is `STRIPE_CONNECTOR_WEBHOOK_SECRET`                                                                                                                                  |
| Mercado Pago | `MERCADO_PAGO_ACCESS_TOKEN` (Your integrations → application → Credentials). Webhooks → topic Payments → inbound address; the secret signature is `MERCADO_PAGO_WEBHOOK_SECRET`                                                                                                                                                                                                |
| WhatsApp     | developers.facebook.com → Business app → WhatsApp → API setup: `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` (permanent token of a system user). App settings → Basic: `WHATSAPP_APP_SECRET`. Webhooks: callback = inbound address, verify token = a value you choose as `WHATSAPP_VERIFY_TOKEN`, field `messages`. `WHATSAPP_API_VERSION` is optional (default `v23.0`) |
| Pix, e-mail  | `INBOUND_SIGNING_SECRET`: `echo "whsec_$(openssl rand -base64 24)"`; the sender signs as Standard Webhooks                                                                                                                                                                                                                                                                     |

Send a WhatsApp message with an API key of that workspace (outside the 24-hour window Meta only delivers approved templates):

```bash
curl -X POST $APP_URL/v1/whatsapp/messages -H "authorization: Bearer $NUNCIA_API_KEY" \
  -H 'content-type: application/json' -d '{"to":"<country code and number>","text":"Your order is ready"}'
```

### Plans and billing

Plans last 12 months. Limits are in `src/domain/plans.ts`; prices are yours:

| Variable                                                    | What it is                                                                                                                                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PLAN_STUDIO_PRICE_CENTS`, `PLAN_AGENCY_PRICE_CENTS`        | Yearly price in cents; a plan without a price is not offered                                                                                                                                                        |
| `BILLING_CURRENCY`                                          | Default `brl`; must match the provider account                                                                                                                                                                      |
| `BILLING_MIN_PART_CENTS`                                    | Smallest partial payment, default `500`                                                                                                                                                                             |
| `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`               | Endpoint `APP_URL/billing/webhooks/stripe`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded` |
| `MERCADO_PAGO_ACCESS_TOKEN` + `MERCADO_PAGO_WEBHOOK_SECRET` | Webhook `APP_URL/billing/webhooks/mercado-pago`, topic Payments                                                                                                                                                     |

A provider appears only with both its key and its webhook secret. The plan starts when the order is fully paid; a full refund takes it back. Card instalments on Stripe exist only for accounts and cards Stripe supports (for example Brazil and Mexico), and the buyer picks the count on Stripe's page; on Mercado Pago the chosen count is the maximum offered. Mercado Pago allows one webhook secret per application, so use separate applications if the connector and billing must not share notifications. The operator workspace (`CONNECTORS_WORKSPACE_ID`) has no limits.

## Deploy

```bash
npm ci
npx wrangler login
npx wrangler d1 create nuncia
# paste the printed id into wrangler.toml as database_id
npx wrangler d1 migrations apply nuncia --remote
npx wrangler deploy
npx wrangler secret put DATA_KEY       # openssl rand -base64 32
npx wrangler secret put APP_URL        # https://your-domain (no trailing slash)
npx wrangler secret put MAIL_HOST      # and MAIL_PORT, MAIL_SECURE, MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM, OPERATOR_EMAIL
# then the connector and billing variables you use, one `secret put` each
```

Before taking money, run one test-mode payment with each provider and confirm the webhook arrives. Never set `ALLOW_INSECURE_DESTINATIONS` in production.

## Run from source

```bash
npm run dev                 # wrangler dev on 127.0.0.1:8787, D1 local, cron every minute
npm run db:migrate:local    # apply the D1 migrations to the local database
```

Pages: `/` (landing) · `/docs` (publish + verify snippets, OpenAPI link) · `/timetable` · `/destinations` · `/connectors` · `/account` · `/proof.html#<token>` (public proof).

## How to test

The same commands CI runs:

```bash
npm run check        # typecheck (two tsconfigs) + eslint + prettier --check
npm test             # unit + integration: the real app over in-memory D1, clock/network/mail doubled
npm run test:e2e     # Playwright, full flows at 390, 768, 1366 and 1440
npm run screenshots  # records capturas/ from its own local server
```

`test:e2e` starts its own doubles: a stub endpoint that receives deliveries and a stub SMTP that captures the recovery email, so a clean clone runs with `npm ci` and no network access to third parties.

## Decisions

| Folder             | What lives there                                                  | Why this and not that                                                 |
| ------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------- |
| `src/domain/`      | Pure rules: retry schedule, signing, validation, roles, url-guard | No I/O, so the hardest rules are unit-tested without a database       |
| `src/services/`    | Use cases over D1 (auth, delivery, proofs, deliveries…)           | Controllers stay thin; one responsibility per file                    |
| `src/routes/`      | Hono routing + HTTP concerns (cookies, same-origin, ip)           | The framework stays at the edge only                                  |
| `src/client/`      | No framework: typed TS modules per page, esbuild bundling         | The grid is hand-drawn SVG; a virtual-DOM layer would fight it        |
| `src/client/i18n/` | Three catalogs + `t()`                                            | The only files above 300 lines — text catalogs, documented exception  |
| `src/seed/`        | Optional example workspace                                        | Real signatures and attempt rows, only by explicit command            |
| `migrations/`      | Drizzle-generated SQL                                             | Applied by wrangler; the test helper replays the same files           |
| `sdk/`             | TypeScript verifier + Python example                              | The receiver side is part of the promise "provable"                   |
| `e2e/`             | Playwright specs + stub server                                    | Full flows over real HTTP, including the cron sweep via `__scheduled` |
| `test/`            | Vitest: unit + integration over Miniflare D1                      | Faster and sharper than e2e for backoff and leasing rules             |

Why a D1 retry queue instead of Queues/Durable Objects: the delivery log needs the attempts and the schedule to be **queryable rows** for drawing and audit; the cron sweep leases due rows in one statement. Why Standard Webhooks: a spec receivers can verify with the shipped SDK. Why Geist and Geist Mono: two self-hosted variable fonts (OFL) cover the interface and the signed headers, with no CDN. Icons are Remix Icon (Apache-2.0, `public/licenses/`), embedded at build.

## i18n

English is the default; Português (pt-BR) and Español ship in the language picker (stored per browser). The product name is the same in all three.

## FAQ

**Is the time grid the only view?** No — the log lists the same deliveries as text, and the drawer has the full attempt. The grid never carries information alone.

**What happens when a destination is down for hours?** Backoff stretches to 10 h; nothing is lost while the destination is paused — events hold and resume in order.

**Can two people share one workspace?** Yes, with roles: owner (manage), operator (send), viewer (read). Invitations and role changes are audited.

**Does the proof link expose the secret?** No — it shows the signature of that delivery, not the key; the verification command in the proof takes the secret from the receiver's environment.

## Troubleshooting

- **`wrangler dev` does not start**: check that port 8787 is free; the first run applies nothing — migrations are a separate command on purpose.
- **Recovery answers "This server cannot send email right now"**: SMTP is missing or refused the session; the server log has the reason.
- **Destination creation refuses the URL provided**: only public https addresses pass; for local receivers use `.dev.vars` with `ALLOW_INSECURE_DESTINATIONS=1` — never in production.

## Roadmap

- [x] Delivery log, time grid and drawer
- [x] Retry queue with leasing and backoff
- [x] Secret rotation with a two-signature window
- [x] Public proof links
- [x] Move or cancel a scheduled retry
- [x] Order cancel and receipt
- [x] Roles, audit, exports, account deletion
- [x] SDK verification (TypeScript) and Python example
- [ ] Per-destination filters on the publish API
- [ ] Customer portal on a custom domain
- [x] Mercado Pago, Stripe and WhatsApp connectors with signature checks
- [x] Plans with card checkout and partial payment

## Contributing

Bugs and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for the commands and conventions. Small, focused diffs pass faster.

## License

[MIT](LICENSE) © Edson Cantuaria. The signing scheme follows the [Standard Webhooks](https://www.standardwebhooks.com) specification.

## Privacy

Nuncia stores what it must to sign and retry: event bodies, response codes, timestamps. Fonts are self-hosted; outbound requests are your deliveries, your SMTP server and the providers you configure. Passwords are PBKDF2; signing secrets are sealed with AES-GCM; recovery links are single-use and travel only in the URL fragment, which never reaches server logs.

---

<div align="center">
<sub>Nuncia — signed webhooks, retried and on record. Built by <a href="https://edsondev.com.br">Edson Cantuaria</a>.</sub>
</div>
