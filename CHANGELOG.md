# Changelog

All notable changes to Nuncia are documented here. The format follows [Keep a Changelog](https://keepachangelog.com) and the project uses [Semantic Versioning](https://semver.org).

## [Unreleased]

### Changed

- **Renamed to Nuncia** (was Relvo, which collides with the integration router relvo.si and the Relvo ERP). Product, repo, SDK package, session cookie, D1 database name, env prefix and docs follow the new name; the `webhook-*` headers are the open Standard Webhooks ones and are unchanged.
- **New identity:** monochrome steel ink (#1C2430) on ice paper (#F5F7FA) with a burnt signal orange (#B93815) for the HMAC signature, focus and the active item; dark plate only for the delivery console and code. Geist and Geist Mono (OFL, self-hosted, no CDN), 3px radius, 1px rules. Remix Icon 4.8.0 line glyphs (Apache-2.0, pinned: later releases ship under a different licence) embedded at build. New favicon and theme colour.
- **Navigation:** light collapsible sidebar (228px / 60px rail with tooltips, state remembered) with the Operate and Reference groups; account and sign out moved to an account menu; a bottom bar on phones.
- **Landing:** technical spec sheet — headline beside a card with the three signed headers, then the delivery console in three columns at full width, running the product's real rules in the browser; retry ladder, connectors, proof, plan limits from the code and a disclosure FAQ.
- **Access pages:** one centred card.
- **Controls:** every control is custom (button, input, textarea, combobox, checkbox, radio, switch, tooltip, menu, dialog, toast, disclosure); no native select, details, title tooltip or alert/confirm/prompt remains.

### Added

- Move or cancel a scheduled retry (`POST /api/deliveries/:id/reschedule` and `/cancel`, audited); a cancelled message can still be redelivered by hand.
- Cancel an unpaid order and read the receipt of a paid one (`POST /api/billing/orders/:id/cancel`, `GET /api/billing/orders/:id/receipt`).
- `e2e/ops-journey.spec.ts`: one account, created in the flow, crossing destinations, deliveries, retry control, keys, audit and sign-in.

### Fixed

- Rate limits read `cf-connecting-ip` first and then the right-most `x-forwarded-for` hop.
- Outdated requests are cancelled; a dropped connection keeps the session and offers another try.
- Dialogs and the delivery drawer lock the page behind them; each panel scrolls on its own.
- The sidebar no longer covers the documentation page for a signed-in reader.
- The time grid no longer draws negative shapes while hidden on a phone.
- Mobile delivery rows no longer inherit the table cell borders.

## [1.2.0] - 2026-12-12

### Changed

- **Rebrand:** product renamed from Nuncia to Nuncia across all visible surfaces (UI, landing, docs, READMEs, package.json, wrangler.toml, manifest, i18n catalogs, email templates, SDK). The D1 database name remains `nuncia` in `wrangler.toml` to avoid a destructive migration; internal identifiers that would break migrations or applied schema were kept.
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

[1.0.0]: https://github.com/edsoncantuaria/nuncia/releases/tag/v1.0.0
