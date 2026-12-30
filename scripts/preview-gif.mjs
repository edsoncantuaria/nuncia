/**
 * Records docs/assets/preview.gif from the running product: a test event leaves,
 * the destination refuses it, the next try appears dashed, then the drawer and the proof.
 * Frames come from the real app with the demonstration data; reduced motion keeps them steady.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { chromium } from '@playwright/test';

const PORT = 18889;
const BASE = `http://127.0.0.1:${PORT}`;
// Local capture account only; a fresh random password on every run.
const SEED_PASSWORD = randomUUID();
const PERSIST = '.wrangler/preview';
const OUT = 'docs/assets/preview.gif';
const FRAMES = 'docs/assets/.frames';
const FPS = 3;

const run = (command, env = {}) => {
  const result = spawnSync(command, { shell: true, stdio: 'inherit', env: { ...process.env, ...env } });
  if (result.status !== 0) throw new Error(`command failed: ${command}`);
};

// A previous run can leave workerd holding the port; start clean.
spawnSync('fuser -k 18889/tcp', { shell: true });
spawnSync('sleep 0.4', { shell: true });

rmSync(PERSIST, { recursive: true, force: true });
rmSync(FRAMES, { recursive: true, force: true });
run('npx wrangler d1 migrations apply nuncia --local --persist-to .wrangler/preview');
run('npx tsx scripts/seed-demo.ts', {
  NUNCIA_PERSIST_TO: `${PERSIST}/v3`,
  DATA_KEY: 'preview-data-key',
  SEED_PASSWORD,
});

const server = spawn(
  'npx',
  [
    'wrangler',
    'dev',
    '--local',
    '--port',
    String(PORT),
    `--persist-to ${PERSIST}`,
    '--var DATA_KEY:preview-data-key',
    `--var APP_URL:${BASE}`,
    '--var RATE_LOGIN_MAX:100',
  ],
  { shell: true, stdio: 'ignore', detached: true },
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

  mkdirSync(FRAMES, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    locale: 'en-US',
    deviceScaleFactor: 1,
  });
  const login = await context.request.post(`${BASE}/api/auth/login`, {
    data: { email: 'demo@nuncia.test', password: SEED_PASSWORD },
  });
  if (!login.ok()) throw new Error('demo sign-in failed; the seed must run first');
  const page = await context.newPage();

  let frame = 0;
  const shoot = async () => {
    frame += 1;
    const name = String(frame).padStart(2, '0');
    await page.evaluate('document.fonts.ready');
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${FRAMES}/frame-${name}.png`, animations: 'disabled' });
  };

  await page.goto(`${BASE}/timetable.html`);
  await page.locator('#rows tr').first().waitFor({ timeout: 30_000 });
  await shoot();
  await shoot();

  await page.click('#send');
  await page.waitForTimeout(400);
  await shoot();
  await page.locator('dialog .actions .btn').click();
  for (let answer = 0; answer < 3; answer += 1) {
    await page.waitForTimeout(500);
    await shoot();
  }

  await page.click('.row-btn');
  await page.waitForTimeout(600);
  await shoot();
  await page.locator('[data-copy="1"]').click();
  await shoot();

  await page.goto(`${BASE}/proof.html#sample`);
  await page.locator('#board svg').waitFor({ timeout: 30_000 });
  await shoot();
  await shoot();

  await browser.close();
  run(
    `ffmpeg -y -framerate ${FPS} -i ${FRAMES}/frame-%02d.png -vf "scale=1100:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none" -loop 0 ${OUT}`,
  );
  rmSync(FRAMES, { recursive: true, force: true });
  process.stdout.write(`preview written to ${OUT}\n`);
} finally {
  if (server.pid) {
    try {
      process.kill(-server.pid, 'SIGKILL');
    } catch {
      /* the tree already exited */
    }
  }
}
