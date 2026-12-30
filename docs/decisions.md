# Decisions

Why Nuncia is the way it is. Each entry names the reference it mirrors, what was taken, and where it diverged.

## References

| Reference                                                                   | What was mirrored                                                                                                                 | Where                                                   | Divergence                                                             |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------- |
| standard-webhooks/standard-webhooks                                         | Signing scheme: `webhook-id`, `webhook-timestamp`, `webhook-signature: v1,<base64 HMAC-SHA256>`, rotation carries both signatures | `src/domain/signing.ts`, `src/services/send.ts`         | Headers only; no custom schema enforcement on the payload              |
| svix / hookdeck comparisons (market survey, `fila/trabalho/59/pesquisa.md`) | Endpoint-per-customer, retries with backoff, manual redelivery, secret rotation, attempt logs                                     | whole product                                           | The timetable drawing is the differentiator; they show tables          |
| cloudflare/workers-sdk (issue reference for structure)                      | Config in `wrangler.toml`, migrations as plain SQL, `wrangler dev` local D1                                                       | `wrangler.toml`, `migrations/`, `scripts/`              | Tests drive the app directly through Hono instead of a deployed worker |
| Geist + Geist Mono (fonts)                                                  | Two variable fonts: sans interface + mono signed headers, self-hosted woff2                                                       | `public/fonts/`, `scripts/build-icons.mjs` (Remix Icon) | CASL and MONO axes pinned, no italics                                  |

Icons are Remix Icon `4.8.0`, pinned exactly: it is an Apache-2.0 release (text in `public/licenses/`); 4.9.x ships a custom "Remix Icon License", so upgrading needs a licence review.

On the dark console the signal orange is lightened (`--signal-hi`, #F4805C): #B93815 on #11161D is about 3:1, below AA for the signature text.

## Structure

| Folder           | Responsibility                                                                  | Rule                                                      |
| ---------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `src/domain/`    | Pure rules (retry, signing, validation, roles, url-guard, connectors contracts) | No I/O; every rule unit-tested                            |
| `src/services/`  | Use cases over D1                                                               | One responsibility per file; controllers only orchestrate |
| `src/routes/`    | Hono routing, cookies, same-origin, client IP                                   | No business rules                                         |
| `src/client/`    | One TS module per page + shared views/lib                                       | No framework; the grid is SVG built by hand               |
| `src/seed/`      | Optional example workspace                                                      | Real signatures, explicit command only                    |
| `src/providers/` | One REST client per provider                                                    | Through the injected `fetch`; tests double it there       |
| `test/`, `e2e/`  | Vitest over Miniflare D1; Playwright over `wrangler dev`                        | The same migrations and app object as production          |

## Notable choices

1. **D1 retry queue instead of Queues/Durable Objects** — the timetable must query attempts and schedules as rows to draw and audit them; `deliverDue` leases due rows with one conditional `UPDATE`, proven race-safe by the parallel-sweep test. Queues would hide the schedule the product draws.
2. **Delivery synchronously on test/sample, sweep by cron otherwise** — the "send test" path answers with the real response code so the person sees the result at once; published events return `202` and deliver in the background via `waitUntil`, with the minute cron as the safety net.
3. **Body stored once, signed at send time** — attempts keep the signature they actually carried, so the drawer always shows history, not a re-computation.
4. **Client without a framework** — three catalogs and ~20 typed modules; esbuild does the bundling; no hydration, no virtual DOM against hand-made SVG.
5. **`no-console` in `src/`** — errors surface as translated messages or structured logs (`onError`); the only console uses are `console.error` for unexpected errors and SMTP failures.
6. **No key or address in `wrangler.toml`** — a `[vars]` entry would reach production and block a secret of the same name. Local values live in `.dev.vars`.
7. **File size limits** — production files ≤ 300 lines. The three i18n catalogs (`src/client/i18n/en|pt|es.ts`, 427/417/416 lines) exceed it on purpose: they are text catalogs, the documented exception in the clean-code standard; splitting them by screen would hide duplicate keys across files.
8. **Rate limits with optional ceilings** — the doors stay tight by default (register 10/h per IP) and each ceiling accepts a `RATE_<BUCKET>_MAX` override. The e2e suite, which registers dozens of accounts from one IP, raises them at boot; the limit mechanism itself keeps integration coverage (`test/integration/auth.test.ts`).
9. **`capturas/` and reports are gitignored** — the screenshots are reproducible with `npm run screenshots`; only README-referenced images under `docs/` are committed.

## Production

- **Provider credentials are deployment secrets, bound to one workspace.** Registration is open, so without `CONNECTORS_WORKSPACE_ID` any new account could receive or send with the operator's credentials. Per-workspace credentials were not built: the product is self-hosted by one operator.
- **No official SDKs.** The calls needed are a handful of REST requests and HMAC checks; Workers' `fetch` and WebCrypto cover them without new dependencies.
- **Signature first, token second.** The path token only selects the workspace. Pix and e-mail have no provider of their own here, so they require Standard Webhooks signatures.
- **The payment is the source of truth.** Mercado Pago notifications carry only an id and the payment is read from the API; Stripe sessions are re-read for connector events.
- **Yearly one-time purchase, not a card subscription.** Instalments and partial payment apply to a purchase. The plan starts when the order is fully paid (paying a part activates nothing); a full refund removes the year and reopens the order. Partial refunds and a second checkout paid for the same balance are left to the operator to refund in the provider's panel.
- **Limits only where billing is enabled**, and never for the operator's workspace, so a self-hosted install without billing is not capped.
- **Settlement runs as one D1 batch** with conditional updates, so a repeated notification cannot extend a plan twice.
- **Unknown address in recovery probes SMTP**, so a broken mail server answers `503` for every address and does not reveal which ones exist.
