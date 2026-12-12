# Changelog

All notable changes to Relvo are documented here. The format follows [Keep a Changelog](https://keepachangelog.com) and the project uses [Semantic Versioning](https://semver.org).

## [1.2.0] - 2026-12-12

### Changed

- **Rebrand:** product renamed from Marey to Relvo across all visible surfaces (UI, landing, docs, READMEs, package.json, wrangler.toml, manifest, i18n catalogs, email templates, SDK). The D1 database name remains `marey` in `wrangler.toml` to avoid a destructive migration; internal identifiers that would break migrations or applied schema were kept.
- **Visual identity:** new violet-dominant palette (#8B5FBF background, #FBF7FF surface, #34104D ink, #E8A812 action yellow, #1E7A46 delivered green, #D96C00 retrying orange, #C1272D failed red). Parallelogram logo oriented in the direction of travel. Semantic status trio with icon + label, AA contrast.
- **Landing & app background:** true violet field (#8B5FBF) on landing and timetable, not pastel + white.

## [1.1.0] - 2026-12-11

### Added

- Real Mercado Pago, Stripe and WhatsApp Cloud API clients; `POST /v1/whatsapp/messages`.
- Signature verification on every inbound connector (`Stripe-Signature`, `x-signature`, `X-Hub-Signature-256`, Standard Webhooks for Pix and e-mail) and the WhatsApp subscription handshake.
- Plans with limits, yearly card checkout on Stripe or Mercado Pago (2 to 12 instalments, partial payment) and signed billing webhooks.
- Migration `0001`: plan columns and billing tables.

### Changed

- **Breaking:** inbound addresses refuse unsigned requests and need `CONNECTORS_WORKSPACE_ID`.
- `DATA_KEY` and `APP_URL` left `wrangler.toml`; the API answers `503 not_configured` without them. `database_id` is filled in by whoever deploys.
- Mail failures are visible: recovery, invitations and quote requests answer `503`; an invitation link is never returned to the browser.
- Connector test runs mark their events with `test: true`.
- The optional seed prints a random password instead of a fixed one.

## [1.0.0] - 2026-12-10

### Added

- Timetable of deliveries: every attempt of the last 24 hours drawn on a time grid, with the next retry dashed at its scheduled time; the same deliveries always listed as text; mobile layout runs time down the page.
- Delivery drawer: attempts with code and latency, the signed request (Standard Webhooks headers), the response kept from the destination, copy as JSON/headers/curl, redeliver and proof actions.
- Durable retry queue over D1: backoff of +30 s, +5 min, +30 min, +2 h, +5 h, +10 h; seventh failure is final; `410 Gone` stops at once; due messages leased so parallel sweeps never double-send; paused destinations hold events and resume in order.
- Publish API `POST /v1/events` with bearer API keys and per-destination idempotency keys.
- Destinations: create, edit, pause/resume, delete (attempt log kept), secret shown once, rotation with a 24 h window that carries both signatures in one header.
- Redelivery: single, with the original `webhook-id`; bulk of exactly the unfinished deliveries, behind an explicit confirmation with the exact count.
- Public proof links: expiring (1/7/30 days), revocable, read-only page with the attempt table, the signature and a verification command.
- Connectors: seven demonstration contracts (WhatsApp, Pix, Mercado Pago, Stripe, Google Sheets, n8n, e-mail) with sample runs, an inbound address and a run log; all labeled as demonstration.
- Accounts: self-hosted register, login and password recovery (single-use links over SMTP), roles owner/operator/viewer enforced server-side, invitations, audit trail, CSV/JSON export, workspace deletion behind a typed confirmation.
- Client: no framework — typed TypeScript modules per page, hand-drawn SVG grid, i18n EN/pt-BR/es, light and dark themes, `prefers-reduced-motion` respected, UI in three languages.
- Tests: Vitest unit + integration (the real app over in-memory D1 with clock, network and mail doubled) and Playwright e2e across 390, 768, 1366 and 1440 with stub delivery endpoint and stub SMTP.
- SDK: TypeScript verifier (`sdk/typescript`) with tests, Python verification example, OpenAPI document at `/openapi.json`.

[1.0.0]: https://github.com/edsoncantuaria/marey/releases/tag/v1.0.0
