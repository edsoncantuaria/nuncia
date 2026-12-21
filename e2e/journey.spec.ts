import { expect, test } from '@playwright/test';
import { addDestination, anonymous, DESTINATION_URL, register, script, sendTest, signOut } from './helpers';

test('a delivery travels from test to proof and back', async ({ page, request }) => {
  const email = await register(page);
  await addDestination(page, 'Checkout', DESTINATION_URL, 'order.created');

  await sendTest(page, 'order.created');
  await page.click('.row-btn');
  const drawer = page.locator('#drawer');
  await expect(drawer.locator('[data-try]')).toHaveCount(1);
  await expect(drawer.locator('#request')).toContainText('webhook-signature: v1,');
  await expect(drawer.locator('#answer')).toContainText('200');

  // The proof is public: it opens without a session and shows the same attempt.
  await drawer.locator('#proof').click();
  const create = page.locator('dialog', { has: page.locator('#ttl') });
  await create.locator('.actions .btn').click();
  const ready = page.locator('dialog', { has: page.locator('#proof-url') });
  const url = await ready.locator('#proof-url').inputValue();
  await ready.locator('[data-cancel]').click();
  const visitor = await anonymous(page);
  await visitor.goto(url);
  await expect(visitor.locator('h1')).toContainText(/Delivered at/i);
  await expect(visitor.locator('#main')).toContainText('order.created');
  await expect(visitor.locator('#v-signature')).toContainText('v1,');
  await visitor.context().close();

  // Redelivery appends a second attempt with the same webhook id.
  await drawer.locator('#redeliver').click();
  await expect(drawer.locator('[data-try]')).toHaveCount(2);
  await expect(page.getByRole('status')).toContainText('200');

  // Bulk redelivery states the exact count and asks before sending. One failing
  // delivery is queued first, so there is something unfinished to confirm.
  await script(request, [[500, 1]]);
  await sendTest(page, 'order.created');
  await page.goto('/timetable.html');
  await page.click('#bulk');
  const bulk = page.locator('dialog');
  await expect(bulk.locator('h2')).toContainText('1');
  await bulk.locator('.actions .btn').click();
  await expect(page.getByRole('status')).toContainText('1');

  await page.goto('/destinations.html');
  await expect(page.locator('.st')).toContainText('Receiving');

  await signOut(page);
  await page.goto('/signin.html');
  await page.fill('#email', email);
  await page.fill('#password', 'not-the-password');
  await page.click('.auth-main form .btn');
  await expect(page.getByRole('status')).toContainText(/do not match|não conferem/);
});
