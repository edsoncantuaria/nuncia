<a id="readme-top"></a>

<div align="center">

<img src="public/favicon.svg" alt="Marey logo" width="160">

# Marey

**Signed webhooks on a timetable.**

Every attempt and the next retry, drawn where it happens in time — so you can _show_ what arrived, what failed and when it goes out again, instead of searching a log.

For developers and small agencies who have to prove deliveries to clients.

[Quickstart](#quickstart) · [What it is](#what-it-is) · [Install](#install) · [Tests](#how-to-test) · [License](#license)

English · [Português](README.pt-BR.md) · [Español](README.es.md)

![CI](https://github.com/edsoncantuaria/marey/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-blue)

</div>

> [!IMPORTANT]
> This repository is a working product for **self-hosting**, not a hosted service. Connectors are **demonstration contracts** (simplified payloads written for this project, no partnership or certification implied). The seeded demo workspace uses `example.*` addresses and is labeled as demo data on every screen. There is no checkout or pricing in v1 — a quote form asks for a pilot.

## What it is

Marey receives events from your system through a small publish API, signs each delivery following [Standard Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`), and draws **every attempt on a timetable**: distance on the grid is real time, the next retry appears dashed at the moment it is scheduled, and a destination in trouble becomes a recognizable shape — with the same deliveries always listed as text below.

The workflow it serves is the "did your system receive it?" conversation: open the attempt, show the signed request and the response it got, redeliver with the same `webhook-id`, and hand the client a **public proof link** that expires.

### What it is not

- Not a SaaS: you deploy your own Worker; no accounts are created outside your D1 database.
- Not a gateway: it delivers HTTP POST only, and stores only what it needs to sign and retry.
- Not a certified integration: the connector catalog (Pix, Mercado Pago, Stripe, WhatsApp, Google Sheets, n8n, e-mail) maps simplified sample payloads and says so on screen.
- No billing: v1 has a proposal form, not a checkout.

## Quickstart

```bash
npm ci
npm run dev            # http://127.0.0.1:8787 — register on first use
```

To look at a populated timetable instead (demonstration data, labeled on screen):

```bash
npm run db:migrate:local
npm run seed:demo      # email: demo@marey.test · password: demo-marey-2026
```

Send your first event:

```bash
curl -X POST http://127.0.0.1:8787/v1/events \
  -H "authorization: Bearer $MAREY_API_KEY" -H 'content-type: application/json' \
  -d '{"type":"order.created","data":{"order_id":"ord_1"},"idempotencyKey":"ord_1"}'
```

Expected answer: `{"messages":[{"id":"msg_…","duplicate":false}]}` and `202 Accepted` — then the attempt appears on the timetable, signed, within a minute.

## Features

| You can                                                                                                   | Where to check it                                           |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Draw every delivery of the last 24 h on a time grid, with the next retry dashed                           | `/timetable` · `test/integration/delivery.test.ts`          |
| Open an attempt: signed request, response headers and body, latency                                       | drawer · `test/integration/delivery.test.ts`                |
| Retry automatically: +30 s, +5 min, +30 min, +2 h, +5 h, +10 h; 7th failure is final; `410` stops at once | `src/domain/retry.ts` · `test/integration/delivery.test.ts` |
| Redeliver one delivery or a confirmed batch, keeping the original `webhook-id`                            | drawer · `e2e/journey.spec.ts`                              |
| Rotate a signing secret with a 24 h window that carries both signatures                                   | `/destinations` · `test/integration/delivery.test.ts`       |
| Publish events with an API key and idempotency keys                                                       | `POST /v1/events` · `test/integration/delivery.test.ts`     |
| Share a public, expiring proof link of one delivery (1/7/30 days)                                         | drawer · `test/integration/sharing.test.ts`                 |
| Invite operators and viewers; roles are enforced server-side                                              | `/account` · `test/integration/auth.test.ts`                |
| Export attempts as CSV or JSON; audit trail; delete the whole workspace                                   | `/account` · `test/integration/auth.test.ts`                |
| Map provider payloads through connector contracts (demo)                                                  | `/connectors` · `test/integration/sharing.test.ts`          |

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

|                                                           |                                                                |
| --------------------------------------------------------- | -------------------------------------------------------------- |
| ![Timetable at 1440](docs/screenshots/timetable-1440.png) | ![Delivery drawer](docs/screenshots/timetable-detail-1440.png) |
| Timetable: every attempt on the grid                      | The drawer: signed request, response, redeliver, proof         |
| ![Timetable at 390](docs/screenshots/timetable-390.png)   | ![Destinations](docs/screenshots/destinations-1440.png)        |
| Mobile: time flows down                                   | Destinations and the rotation window                           |
| ![Connectors](docs/screenshots/connectors-1440.png)       | ![Proof](docs/screenshots/proof-1440.png)                      |
| Connector contracts (demonstration)                       | Public proof link                                              |

The kit is generated by `npm run screenshots` (writes `capturas/<screen>-<width>.png` at 390, 768, 1366 and 1440) and `npm run preview` (writes `docs/assets/preview.gif` from the same flow). `public/og.png` is the social preview. The images this README references are committed under `docs/screenshots/`; the full `capturas/` set stays local.

## Requirements

- Node.js ≥ 22.18 (tested with 22.x) and npm
- For e2e: the Chromium that `npx playwright install chromium` provides
- Any machine that runs `wrangler dev` (Linux, macOS, Windows/WSL)

## Install

```bash
git clone https://github.com/edsoncantuaria/marey.git
cd marey
npm ci
```

No secrets are needed to run locally: `wrangler.toml` carries a development-only `DATA_KEY`, and `.dev.vars.example` lists the names a real deployment fills in (never the values).

## Run from source

```bash
npm run dev                 # wrangler dev on 127.0.0.1:8787, D1 local, cron every minute
npm run db:migrate:local    # apply the D1 migrations to the local database
npm run seed:demo           # demonstration workspace (labeled on screen)
```

Pages: `/` (landing) · `/docs` (publish + verify snippets, OpenAPI link) · `/timetable` · `/destinations` · `/connectors` · `/account` · `/proof.html#<token>` (public proof).

### Deployment notes

A real deployment must set, as Worker secrets: `DATA_KEY` (seals signing secrets at rest), SMTP (`MAIL_*`, `MAIL_FROM`), `OPERATOR_EMAIL` and `APP_URL` with your hostname. Create the D1 database with `wrangler d1 create` and put its id in `wrangler.toml`. Until SMTP is configured, password recovery answers `503 mail_unavailable` instead of pretending to send.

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
| `src/services/`    | Use cases over D1 (auth, delivery, proofs, timetable…)            | Controllers stay thin; one responsibility per file                    |
| `src/routes/`      | Hono routing + HTTP concerns (cookies, same-origin, ip)           | The framework stays at the edge only                                  |
| `src/client/`      | No framework: typed TS modules per page, esbuild bundling         | The grid is hand-drawn SVG; a virtual-DOM layer would fight it        |
| `src/client/i18n/` | Three catalogs + `t()`                                            | The only files above 300 lines — text catalogs, documented exception  |
| `src/seed/`        | Demonstration workspace                                           | Real signatures and attempt rows, so screens show truth, labeled demo |
| `migrations/`      | Drizzle-generated SQL                                             | Applied by wrangler; the test helper replays the same files           |
| `sdk/`             | TypeScript verifier + Python example                              | The receiver side is part of the promise "provable"                   |
| `e2e/`             | Playwright specs + stub server                                    | Full flows over real HTTP, including the cron sweep via `__scheduled` |
| `test/`            | Vitest: unit + integration over Miniflare D1                      | Faster and sharper than e2e for backoff and leasing rules             |

Why a D1 retry queue instead of Queues/Durable Objects: the timetable needs the attempts and the schedule to be **queryable rows** for drawing and audit; the cron sweep leases due rows in one statement. Why Standard Webhooks: a spec receivers can verify with the shipped SDK. Why Recursive alone: one variable font covers interface and monospace data without loading two families.

## i18n

English is the default; Português (pt-BR) and Español ship in the language picker (stored per browser). The product name is the same in all three.

## FAQ

**Is the timetable just a chart?** No — the list under the grid shows the same deliveries as text, and the drawer has the full attempt. The grid never carries information alone.

**What happens when a destination is down for hours?** Backoff stretches to 10 h; nothing is lost while the destination is paused — events hold and resume in order.

**Can two people share one workspace?** Yes, with roles: owner (manage), operator (send), viewer (read). Invitations and role changes are audited.

**Does the proof link expose my secret?** No — it shows the signature of that delivery, not the key; the verification command in the proof takes the secret from the receiver's environment.

## Troubleshooting

- **`wrangler dev` does not start**: check that port 8787 is free; the first run applies nothing — migrations are a separate command on purpose.
- **Recovery answers "This server cannot send email yet"**: SMTP is not configured locally; that message is the honest state, not a bug.
- **Destination creation refuses my URL**: only public https addresses pass; for local receivers use `.dev.vars` with `ALLOW_INSECURE_DESTINATIONS=1` — never in production.

## Roadmap

- [x] Timetable grid, list and drawer
- [x] Retry queue with leasing and backoff
- [x] Secret rotation with a two-signature window
- [x] Public proof links
- [x] Roles, audit, exports, account deletion
- [x] SDK verification (TypeScript) and Python example
- [ ] Per-destination filters on the publish API
- [ ] Customer portal on a custom domain
- [ ] Real connector integrations (beyond the demonstration contracts)

## Contributing

Bugs and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for the commands and conventions. Small, focused diffs pass faster.

## License

[MIT](LICENSE) © Edson Cantuaria. The signing scheme follows the [Standard Webhooks](https://www.standardwebhooks.com) specification.

## Privacy

Marey stores what it must to sign and retry: event bodies, response codes, timestamps. No third-party calls at runtime (fonts are self-hosted); the only outbound requests are the deliveries themselves. Passwords are PBKDF2; signing secrets are sealed with AES-GCM; recovery links are single-use and travel only in the URL fragment, which never reaches server logs.

---

<div align="center">
<sub>Marey — the timetable that proves your webhooks. Built by <a href="https://edsondev.com.br">Edson Cantuaria</a>.</sub>
</div>
