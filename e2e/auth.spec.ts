import { expect, test } from '@playwright/test';
import {
  addDestination,
  anonymous,
  emails,
  newEmail,
  register,
  received,
  runSchedule,
  script,
  signIn,
  signOut,
  STUB,
} from './helpers';

test('the forms refuse what the server would refuse', async ({ page }) => {
  await page.goto('/register.html');
  await page.fill('#name', 'A');
  await page.fill('#email', 'not-an-email');
  await page.fill('#newpass', 'short');
  await page.click('.auth-main form .btn');
  await expect(page.locator('.err').first()).not.toHaveText('');
  await expect(page).not.toHaveURL(/timetable/);

  await page.fill('#name', 'Ana Duarte');
  await page.fill('#email', newEmail());
  await page.fill('#newpass', 'a-password-of-twelve');
  await page.click('.auth-main form .btn');
  await page.waitForURL(/\/timetable/);
});

test('a wrong password is refused and the timetable page redirects', async ({ page }) => {
  await register(page, newEmail());
  const stranger = await anonymous(page);
  await stranger.goto('/timetable.html');
  await stranger.waitForURL(/signin/);
  await stranger.fill('#email', 'nobody@example.test');
  await stranger.fill('#password', 'whatever-long');
  await stranger.click('.auth-main form .btn');
  await expect(stranger.getByRole('status')).toContainText(/do not match|não conferem/);
  await stranger.context().close();
});

test('recovery sends a real one-use link and the new password signs in', async ({ page, request }) => {
  const email = await register(page);
  await signOut(page);

  await page.goto('/recover.html');
  await page.fill('#email', email);
  await page.click('.auth-main form .btn');
  await expect(page.locator('h1')).toContainText(/Link on its way/i);

  const mail = (await emails(request)).at(-1);
  expect(mail?.to).toBe(email);
  const link = /https?:\/\/\S+\/recover#\S+/.exec(mail?.text ?? '')?.[0];
  expect(link).toBeTruthy();
  // Leaving /recover first makes the link a real load, like opening it from a mail client.
  await page.goto('/');
  await page.goto(link as string);
  await page.fill('#newpass', 'the-replacement-key');
  await page.click('.auth-main form .btn');
  await expect(page.locator('h1')).toContainText(/Password saved/i);

  // The link was single use: opening it again cannot set another password.
  await page.goto('/');
  await page.goto(link as string);
  await page.fill('#newpass', 'a-third-password-x');
  await page.click('.auth-main form .btn');
  await expect(page.getByRole('status')).toContainText(/already used or has expired/i);

  await signIn(page, email, 'the-replacement-key');
});

test('recovery of an unknown address answers the same way', async ({ page, request }) => {
  await page.goto('/recover.html');
  await page.fill('#email', 'ghost@example.test');
  await page.click('.auth-main form .btn');
  await expect(page.locator('h1')).toContainText(/Link on its way/i);
  expect((await emails(request)).filter((mail) => mail.to === 'ghost@example.test')).toHaveLength(0);
});

test('the destination form validates before sending anything', async ({ page }) => {
  await register(page);
  await page.goto('/destinations.html');
  await page.click('#add');
  const form = page.locator('dialog', { has: page.locator('#f-name') });
  await form.locator('#f-name').fill('Checkout');
  await form.locator('#f-url').fill('not a url');
  await form.locator('.actions .btn').click();
  await expect(form.locator('.field[data-name=url] .err')).toContainText(/full address/);

  await form.locator('#f-url').fill('ftp://intranet.local/hook');
  await form.locator('.actions .btn').click();
  await expect(form.locator('.field[data-name=url] .err')).not.toBeEmpty();

  await form.locator('#f-url').fill('https://checkout.example.com/hook');
  await form.locator('.actions .btn').click();
  await expect(form.locator('.field[data-name=types] .err')).toContainText(/at least one/);

  // In local mode the loopback stub is a valid destination; creation succeeds end to end.
  await form.locator('input[name=type][value="order.created"]').check();
  await form.locator('#f-url').fill('http://127.0.0.1:28791/in/orders');
  await form.locator('.actions .btn').click();
  const secret = page.locator('dialog', { has: page.locator('#secret') });
  await expect(secret.locator('#secret')).toBeVisible();
  await secret.locator('[data-cancel]').click();
  await expect(page.locator('li', { hasText: 'Checkout' })).toBeVisible();
});

test('the stub script drives a failing delivery into a retry row', async ({ page, request }) => {
  if (test.info().project.name !== '1440px') test.skip();
  await register(page);
  await addDestination(page, 'Checkout', `${STUB}/in/retry-e2e`, 'order.created');

  await script(request, [[500, 1]]);
  await page.goto('/timetable.html');
  await page.click('#send');
  await page.locator('dialog .actions .btn').click();
  const row = page.locator('tr', { hasText: 'order.created' });
  await expect(row).toBeVisible();
  await expect(row).toContainText(/Retry/);

  await page.click('.row-btn');
  const drawer = page.locator('#drawer');
  await expect(drawer.locator('[data-try]')).toHaveCount(2);
  await expect(drawer.locator('[data-try]').last()).toContainText('Scheduled');
  await drawer.locator('[data-try]').first().click();
  await expect(drawer.locator('#answer')).toContainText('unavailable');

  // After the first wait the cron sweep sends attempt 2, which now succeeds.
  await script(request, [[200, 1]]);
  await expect(async () => {
    await runSchedule(request);
    await page.goto('/timetable.html');
    await page.locator('[data-rm="filter"]').click();
    await expect(page.locator('tr', { hasText: 'order.created' })).toContainText('Delivered');
  }).toPass({ timeout: 60_000, intervals: [4_000] });
  await page.click('.row-btn');
  await expect(drawer.locator('[data-try]')).toHaveCount(2);

  // Both tries traveled with the same webhook-id, so the receiver can drop duplicates.
  const hits = await received(request);
  const deliveries = hits.filter((hit) => hit.path === '/in/retry-e2e');
  expect(deliveries).toHaveLength(2);
  expect(deliveries[0]?.id).toBe(deliveries[1]?.id);
  expect(deliveries[1]?.status).toBe(200);
});
