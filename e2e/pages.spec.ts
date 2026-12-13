import { expect, test } from '@playwright/test';
import { addDestination, DESTINATION_URL, register, received, runSchedule } from './helpers';

test('the landing draws the timetable hero and switches languages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#hero svg')).toBeVisible();
  await expect(page.locator('#headline')).toBeVisible();
  await page.click('#play');
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'true');

  await page.locator('.lang-btn').click();
  await page.getByRole('option', { name: 'Português' }).click();
  await expect(page.locator('#headline')).toHaveText(/Mostre o que chegou/);
  await page.locator('.lang-btn').click();
  await page.getByRole('option', { name: 'Español' }).click();
  await expect(page.locator('#headline')).toHaveText(/Muestra qué llegó/);
});

test('with reduced motion the hero still draws and the play control works', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('#hero svg')).toBeVisible();
  await page.click('#play');
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'true');
});

test('the docs explain publish, signing and the SDK', async ({ page }) => {
  await page.goto('/docs.html');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('#main')).toContainText(/publish/i);
  await expect(page.locator('#main pre').first()).toBeVisible();
});

test('a connector sample becomes a real signed delivery', async ({ page, request }) => {
  await register(page);
  await addDestination(page, 'Checkout', DESTINATION_URL, 'payment.approved');

  await page.goto('/connectors.html');
  const row = page.locator('li', { hasText: 'Stripe' });
  await row.locator('[data-act="run"]').click();
  await expect(page.getByRole('status')).toContainText(/1 destination/);

  await runSchedule(request);
  await page.goto('/timetable.html');
  await page.locator('[data-rm="filter"]').click();
  await expect(page.locator('.row-btn', { hasText: 'payment.approved' })).toBeVisible();

  const inbox = await received(request);
  const delivery = inbox.at(-1);
  expect(delivery?.path).toBe('/in/orders');
  expect(delivery?.signature).toMatch(/^v1,/);
  expect(delivery?.body).toContain('"amount":24900');
});

test('the connector page claims no partnership', async ({ page }) => {
  await register(page);
  await page.goto('/connectors.html');
  await expect(page.locator('#main')).toContainText(/No partnership or certification is implied/);
});

test('an unknown address has its own page', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toBeVisible();
});
