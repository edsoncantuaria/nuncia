# Security

## Reporting

Report vulnerabilities privately to **edsoncantuaria@outlook.com** (or a GitHub security advisory on this repository). Please do not open a public issue for anything exploitable. You will get an answer within a few days; fixes land on `main` and are noted in `CHANGELOG.md`.

## Threat model, in short

Nuncia is a single-tenant self-hosted Worker. The surfaces that matter:

| Surface                          | Guard                                                                                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Destination URLs (user supplied) | Public **https** only; private ranges, `.local`/`internal` hosts, embedded credentials and redirects are refused (`src/domain/url-guard.ts`)                                                     |
| Session APIs                     | Same-origin check on `/api/*`; HttpOnly session cookie; rate limits on register, login, recovery, send, publish, proof (fixed windows; ceilings overridable per bucket with `RATE_<BUCKET>_MAX`) |
| Signing secrets                  | Sealed at rest with AES-GCM (`DATA_KEY`); shown once; tail only afterwards; rotation window re-signs with both                                                                                   |
| Passwords                        | PBKDF2-SHA256, 100k iterations, per-user salt; decoy comparison so unknown accounts take the same time                                                                                           |
| Recovery links                   | Single-use token (hashed at rest), 30-minute TTL, all sessions revoked on use, link travels only in the URL fragment                                                                             |
| Publish API                      | Bearer key, hashed at rest, revocable; rate limited per workspace                                                                                                                                |
| Inbound connectors               | Provider signature (`Stripe-Signature`, `x-signature`, `X-Hub-Signature-256`, Standard Webhooks), compared in constant time, plus a secret token in the path                                     |
| Provider credentials             | Environment secrets, usable only by the workspace named in `CONNECTORS_WORKSPACE_ID`                                                                                                             |
| Billing webhooks                 | Signed; amount and currency checked against the stored payment; Mercado Pago status is re-read from its API                                                                                      |
| Proof links                      | Random token hashed at rest, TTL 1/7/30 days, revocable, read-only, rate limited                                                                                                                 |
| Roles                            | `owner` > `operator` > `viewer`, enforced per route server-side                                                                                                                                  |
| Browser                          | Strict CSP (`self` only, no inline), `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `frame-ancestors 'none'`                                                                          |

## Operator responsibilities

- Set a strong `DATA_KEY` in production and rotate it with a migration plan — it seals every signing secret.
- Keep `ALLOW_INSECURE_DESTINATIONS` unset outside local development.
- Configure real SMTP; until then recovery, invitations and quote requests are refused with `503`, not faked.
- The public proof links are readable by anyone holding the token — share them like a PDF of the delivery.

## What Nuncia does not protect against

A compromised receiving endpoint, a compromised Cloudflare account, or an operator leaking their own signing secret. Nuncia proves what was sent and what was answered; it cannot prove what a receiver does with the payload.
