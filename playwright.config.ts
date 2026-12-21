import { defineConfig, devices } from '@playwright/test';

const PORT = 18790;
const STUB = 28791;
const APP_URL = `http://127.0.0.1:${PORT}`;

/** Every width the pipeline requires; the flows run once per width so layout breaks show up. */
const WIDTHS = [390, 768, 1366, 1440] as const;

const VARS = [
  `APP_URL:${APP_URL}`,
  'DATA_KEY:e2e-local-key',
  `MAIL_HOST:127.0.0.1`,
  `MAIL_PORT:28792`,
  'MAIL_SECURE:none',
  'MAIL_FROM:nuncia@stub.local',
  'OPERATOR_EMAIL:operator@stub.local',
  // The suite registers and recovers dozens of accounts from one IP, so the doors open wide;
  // the limits themselves stay proven by the integration tests (test/integration/auth.test.ts).
  'RATE_REGISTER_MAX:500',
  'RATE_RECOVER_MAX:200',
  'RATE_LOGIN_MAX:500',
  // The documented local mode: destinations may point at the loopback stub (the SSRF
  // guard itself is covered by the integration tests in test/integration/delivery.test.ts).
  'ALLOW_INSECURE_DESTINATIONS:1',
]
  .map((v) => `--var ${v}`)
  .join(' ');

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL: APP_URL, locale: 'en-US', trace: 'retain-on-failure' },
  projects: WIDTHS.map((width) => ({
    name: `${width}px`,
    // Chromium everywhere: the device profile brings the viewport and touch; WebKit needs a second browser.
    use: {
      ...devices[width === 390 ? 'iPhone 13' : width === 768 ? 'iPad Mini' : 'Desktop Chrome'],
      browserName: 'chromium',
      viewport: { width, height: width === 390 ? 844 : width === 768 ? 1024 : 900 },
    },
  })),
  webServer: [
    {
      // A previous run can leave workerd or the stub holding the ports; start clean.
      command: 'fuser -k 28791/tcp 28792/tcp 2>/dev/null; sleep 0.4; node e2e/stub-server.mjs',
      url: `http://127.0.0.1:${STUB}/_health`,
      reuseExistingServer: false,
    },
    {
      command: `fuser -k ${PORT}/tcp 2>/dev/null; sleep 0.4; npm run e2e:prepare && npx wrangler dev --local --port ${PORT} --test-scheduled --persist-to .wrangler/e2e ${VARS}`,
      url: `${APP_URL}/`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
