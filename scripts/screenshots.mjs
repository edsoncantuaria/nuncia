/**
 * Records the README captures from the local app with demonstration data:
 * `capturas/<screen>-<width>.png` at 390, 768, 1366 and 1440, plus `public/og.png`. Starts and stops its own server.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { chromium } from '@playwright/test';

const PORT = 18888;
const BASE = `http://127.0.0.1:${PORT}`;
// Local capture account only; a fresh random password on every run.
const SEED_PASSWORD = randomUUID();
const PERSIST = '.wrangler/screenshots';
const WIDTHS = [390, 768, 1366, 1440];
const OUT = process.env.SHOTS_DIR ?? 'capturas';

const APP = [
  ['timetable', WIDTHS],
  ['timetable-detail', [1440, 390], '/timetable.html'],
  ['destinations', WIDTHS],
  ['connectors', [1440, 390]],
  ['account', [1440, 390]],
];
const SITE = [
  ['landing', WIDTHS, '/index.html'],
  ['signin', [1440, 390]],
  ['register', [1440, 390]],
  ['docs', [1440, 390]],
  ['proof', [1440, 390], '/proof.html#sample'],
  ['404', [1440], '/no-such-page'],
].map(([screen, widths, override]) => [screen, widths, override ? `${BASE}${override}` : undefined]);

const run = (command, env = {}) => {
  const result = spawnSync(command, { shell: true, stdio: 'inherit', env: { ...process.env, ...env } });
  if (result.status !== 0) throw new Error(`command failed: ${command}`);
};

// A previous run can leave workerd holding the port; start clean.
spawnSync('fuser -k 18888/tcp', { shell: true });
spawnSync('sleep 0.4', { shell: true });

rmSync(PERSIST, { recursive: true, force: true });
run('npx wrangler d1 migrations apply nuncia --local --persist-to .wrangler/screenshots');
run('npx tsx scripts/seed-demo.ts', { NUNCIA_PERSIST_TO: `${PERSIST}/v3`, DATA_KEY: 'screenshots-key', SEED_PASSWORD });

// Own process group, so the exit can take down the whole wrangler tree (workerd respawns otherwise).
const server = spawn(
  'npx',
  [
    'wrangler',
    'dev',
    '--local',
    '--port',
    String(PORT),
    `--persist-to ${PERSIST}`,
    '--var DATA_KEY:screenshots-key',
    `--var APP_URL:${BASE}`,
    // The kit signs in once per capture, more than the login door allows by default.
    '--var RATE_LOGIN_MAX:100',
  ],
  {
    shell: true,
    stdio: 'ignore',
    detached: true,
  },
);
try {
  let up = false;
  for (let second = 0; second < 90 && !up; second += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    up = await fetch(BASE, { signal: AbortSignal.timeout(3000) }).then(
      (r) => r.ok,
      () => false,
    );
  }
  if (!up) throw new Error('wrangler dev did not come up');

  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  const capture = async (screen, widths, signedIn, override) => {
    for (const width of widths) {
      process.stdout.write(`capturing ${screen}-${width}\n`);
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : width === 768 ? 1024 : 900 },
        reducedMotion: 'reduce',
        locale: 'en-US',
        deviceScaleFactor: 1,
      });
      if (signedIn) {
        const login = await context.request.post(`${BASE}/api/auth/login`, {
          data: { email: 'demo@nuncia.test', password: SEED_PASSWORD },
        });
        if (!login.ok()) throw new Error('demo sign-in failed; the seed must run first');
      }
      const page = await context.newPage();
      const target = override
        ? override.startsWith('http')
          ? override
          : `${BASE}${override}`
        : `${BASE}/${screen}.html`;
      await page.goto(target);
      // The timetable polls every 15 s, so wait for content instead of a quiet network.
      const ready = screen === 'timetable' || screen === 'timetable-detail' ? '#rows' : '#main h1, #main .block, form';
      await page.locator(ready).first().waitFor({ timeout: 30_000 });
      if (screen === 'timetable-detail') {
        await page.locator('.row-btn').first().click();
        await page.waitForTimeout(400);
      }
      await page.evaluate('document.fonts.ready');
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${screen}-${width}.png`, animations: 'disabled' });
      await context.close();
    }
  };

  for (const [screen, widths, override] of SITE) await capture(screen, widths, false, override);
  for (const [screen, widths, override] of APP) await capture(screen, widths, true, override);

  // Social preview: the top of the landing page, at the size link unfurlers expect.
  const card = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    reducedMotion: 'reduce',
    locale: 'en-US',
  });
  await card.goto(`${BASE}/index.html`);
  await card.locator('#con-list .con-final').waitFor();
  await card.evaluate('document.fonts.ready');
  await card.screenshot({ path: 'public/og.png', animations: 'disabled' });

  await browser.close();
  process.stdout.write(`captures written to ./${OUT}\n`);
} finally {
  if (server.pid) {
    try {
      process.kill(-server.pid, 'SIGKILL');
    } catch {
      /* the tree already exited */
    }
  }
}
