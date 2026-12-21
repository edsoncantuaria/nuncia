# Contributing

Thanks for looking at Nuncia. This repository takes small, focused contributions: one behavior per pull request, with a test that proves it.

## What is welcome

- Bug fixes with a failing test first
- Clearer copy (English, Português or Español — same meaning in all three)
- Performance or accessibility improvements with evidence
- Documentation gaps (the README claims must stay reproducible)

## What is out of scope for now

- New connectors with real vendor contracts (the current catalog is demonstration code on purpose)
- Billing, plans or hosted-signup flows
- Front-end frameworks for the client (the grid is hand-drawn SVG on purpose)

## Setup

```bash
git clone https://github.com/edsoncantuaria/nuncia.git
cd nuncia
npm ci
npx playwright install chromium   # only needed for e2e
npm run dev                       # http://127.0.0.1:8787
```

No secrets required locally: `wrangler.toml` carries a development-only `DATA_KEY`, and mail is optional (recovery answers `503` without SMTP, by design).

## Before you open the pull request

```bash
npm run check        # typecheck + eslint + prettier
npm test             # unit + integration
npm run test:e2e     # full flows at 390, 768, 1366 and 1440
```

The same commands run in CI. `npm run screenshots` regenerates `capturas/` when you change a screen; commit only the images the README references under `docs/`.

## Conventions

- **Code**: TypeScript strict; production files stay under 300 lines (i18n catalogs excepted); no `any`, no `@ts-ignore`, no `console.log` in `src/`, no TODO markers.
- **Server rules** live in `src/domain/` as pure functions; use cases in `src/services/`; routes only orchestrate.
- **Validation** is enforced by the server (authority) and mirrored in the client (convenience); every rule has a positive, negative and boundary test.
- **Copy** is human and impersonal (first person only in legal consent), no exaggerated promises; destructive actions always ask inside a product modal, never `alert()`/`confirm()`.
- **Commits**: short imperative subject (`fix: lease due messages once`), no AI tool names or generated-by trailers, author identity is your own.
- **Docs**: three languages change together; the README keeps only claims this repository can reproduce.

## Reporting a bug

Open an issue with: what you did, what you expected, what happened, and the smallest steps to reproduce. Include the output of `npm run check` when it is a build or type problem, and the e2e spec that failed when it is one.
