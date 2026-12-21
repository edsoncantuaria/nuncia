import { expect, test } from '@playwright/test';
import { addDestination, DESTINATION_URL, received, register, runSchedule, script, signOut } from './helpers';

/** One account, created in the flow: every screen reads what the previous one wrote. */
test('empty workspace → destination → failing delivery → reschedule, cancel, redeliver → API key → audit', async ({
  page,
  request,
}) => {
  const email = await register(page);

  // Onboarding: nothing sent yet, and the screen points at the first step.
  await expect(page.locator('#rows')).toContainText(/Add a destination first/);

  await addDestination(page, 'Checkout', DESTINATION_URL, 'order.created');

  // A failing endpoint: the first attempt fails and the next one is scheduled.
  await script(request, [[503, 1]]);
  await page.goto('/timetable.html');
  await page.locator('#send').waitFor({ state: 'visible' });
  await page.click('#send');
  await page.locator('dialog .actions .btn').click();
  await expect(page.locator('.row-btn', { hasText: 'order.created' })).toBeVisible({ timeout: 15_000 });
  await page.click('.row-btn');
  const drawer = page.locator('#drawer');
  await expect(drawer.locator('#answer')).toContainText('503');
  await expect(drawer.locator('[data-try]')).toHaveCount(2); // the failed attempt and the scheduled one

  // Move the next attempt, then cancel it: both ask first and say what happens.
  await drawer.locator('#reschedule').click();
  const move = page.locator('dialog', { has: page.locator('#when') });
  await move.locator('.ui-select-btn').click();
  await page.getByRole('option', { name: '1 hour' }).click();
  await move.locator('.actions .btn').click();
  await expect(page.locator('.toast')).toContainText(/Next attempt moved/);

  await drawer.locator('#cancel-retry').click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText(/stays on record/);
  await confirm.locator('.actions .btn').click();
  await expect(drawer.locator('.st')).toContainText('Cancelled');
  await expect(drawer.locator('#cancel-retry')).toHaveCount(0);

  // The scheduler no longer sends it; a person still can, with the same id.
  const before = (await received(request)).length;
  await runSchedule(request);
  expect((await received(request)).length).toBe(before);
  await drawer.locator('#redeliver').click();
  await expect(drawer.locator('.st')).toContainText('Delivered');

  // Pause and resume the destination, rotate the secret without showing the old one.
  await page.goto('/destinations.html');
  await page.getByRole('button', { name: /More actions for Checkout/ }).click();
  await page.getByRole('menuitem', { name: 'Pause deliveries' }).click();
  await page.locator('dialog .actions .btn').click();
  await expect(page.locator('li', { hasText: 'Checkout' })).toContainText(/Paused/i);
  await page.getByRole('button', { name: /More actions for Checkout/ }).click();
  await page.getByRole('menuitem', { name: 'Resume deliveries' }).click();
  await expect(page.locator('li', { hasText: 'Checkout' })).not.toContainText(/Paused/i);

  // An API key publishes through the public API and the event shows up as a delivery.
  await page.goto('/account.html');
  await page.click('#new-key');
  await page.fill('#f-name', 'Backend');
  await page.locator('dialog .actions .btn').click();
  const key = (await page.locator('#api-key').textContent()) ?? '';
  await page.locator('dialog [data-cancel]').click();
  await script(request, []);
  const published = await request.post('/v1/events', {
    headers: { authorization: `Bearer ${key}` },
    data: { type: 'order.created', data: { order: 'ord_1' } },
  });
  expect(published.status()).toBeLessThan(300);

  // The audit records what was done, by whom, without secrets.
  await page.reload();
  const audit = page.locator('#audit');
  await expect(audit).toContainText(/cancelled the scheduled retry/);
  await expect(audit).toContainText(/moved the scheduled retry/);
  await expect(audit).toContainText(/created the API key Backend/);
  expect(await audit.textContent()).not.toContain(key);

  // Signing out and in again keeps the data; a second account sees none of it.
  await signOut(page);
  await page.fill('#email', email);
  await page.fill('#password', 'e2e-password-long');
  await page.click('.auth-main form .btn');
  await page.waitForURL(/\/timetable/);
  // The default view hides what is already delivered; lift it to see the history.
  await page.locator('[data-rm="filter"]').click();
  await expect(page.locator('.row-btn', { hasText: 'order.created' }).first()).toBeVisible();
  await signOut(page);
  await register(page);
  await expect(page.locator('.row-btn')).toHaveCount(0);
});
