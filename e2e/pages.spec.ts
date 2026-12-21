import { expect, test } from '@playwright/test';
import { addDestination, DESTINATION_URL, register, received, runSchedule } from './helpers';

test('the landing console signs, retries and verifies, and switches languages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#headline')).toBeVisible();
  const list = page.locator('#con-list');
  // The default scenario ends delivered on the third attempt, signed and accepted by the receiver.
  await expect(list).toContainText('Delivered on attempt 3', { timeout: 15_000 });
  await expect(page.locator('#con-sig')).toContainText('webhook-signature: v1,');
  await expect(page.locator('#con-verify')).toContainText('Signature valid');

  // Changing one byte of the body makes the real HMAC check fail.
  await page.locator('label.switch').click();
  await expect(page.locator('#con-verify')).toContainText('Signature mismatch');
  await page.locator('label.switch').click();
  await expect(page.locator('#con-verify')).toContainText('Signature valid');

  // A gone endpoint stops at once; an endpoint that is always down uses every attempt.
  const behaviour = page.locator('#con-form .ui-select-btn');
  await behaviour.click();
  await page.getByRole('option', { name: 'Gone (410)' }).click();
  await page.getByRole('button', { name: 'Send event' }).click();
  await expect(list).toContainText('Stopped: endpoint answered 410 Gone', { timeout: 15_000 });

  await page.locator('.lang-btn').click();
  await page.getByRole('option', { name: 'Português' }).click();
  await expect(page.locator('#headline')).toHaveText(/Todo webhook assinado/);
  await page.locator('.lang-btn').click();
  await page.getByRole('option', { name: 'Español' }).click();
  await expect(page.locator('#headline')).toHaveText(/Cada webhook firmado/);
});

test('with reduced motion the console shows the settled delivery at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('#con-list')).toContainText('Delivered on attempt 3');
  await expect(page.locator('#con-list .con-wait')).toHaveCount(0);
});

test('the landing FAQ opens with its own disclosure, not a native element', async ({ page }) => {
  await page.goto('/');
  const first = page.locator('.acc button').first();
  await first.scrollIntoViewIfNeeded();
  await first.click();
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#faq-1')).toBeVisible();
  expect(await page.locator('details, select:visible, dialog[open]').count()).toBe(0);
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

test('timetable: window combobox, sort toggle, legend popover, send preselect and receipt toast', async ({ page }) => {
  await register(page);
  await addDestination(page, 'Checkout', DESTINATION_URL, 'order.created');

  await page.goto('/timetable.html');
  await page.locator('.lang-btn').click();
  await page.getByRole('option', { name: 'Português' }).click();
  await page.locator('#send').waitFor({ state: 'visible' });

  // The window is a combobox showing the current window.
  const span = page.locator('.windows .ui-select-btn');
  await expect(span).toContainText('Últimas 6 h');
  await span.click();
  await page.getByRole('option', { name: 'Últimas 24 h' }).click();
  await expect(span).toContainText('Últimas 24 h');

  // Sort is a toggle next to the filter button.
  await page.locator('#sort-toggle').click();
  await expect(page.locator('#chips')).toContainText('Mais recentes primeiro');
  await page.locator('#sort-toggle').click();
  await expect(page.locator('#chips')).not.toContainText('Mais recentes primeiro');

  // The legend lives in a popover now. On a narrow screen the grid (and its
  // legend) only show in grid mode, so switch there first.
  if ((page.viewportSize()?.width ?? 1440) < 700) {
    await page.getByRole('button', { name: 'Grade' }).click();
  }
  await page.locator('.legend-row .info').click();
  await expect(page.locator('.pop')).toContainText('Traço preto');
  await page.keyboard.press('Escape');
  await expect(page.locator('.pop')).toHaveCount(0);

  // The send dialog preselects the destination filtered on the board,
  // with its group in the option label.
  await page.locator('#filter-btn').click();
  await page.getByRole('menuitem', { name: 'Checkout' }).click();
  await page.click('#send');
  await expect(page.locator('dialog #d option:checked')).toContainText('Tudo resolvido — Checkout');

  // Send, redeliver, and the toast offers the receipt.
  await page.locator('dialog .actions .btn').click();
  await expect(page.locator('.row-btn', { hasText: 'order.created' })).toBeVisible({ timeout: 15_000 });
  await page.click('.row-btn');
  await page.locator('#drawer #redeliver').click();
  const toast = page.locator('.toast');
  await expect(toast).toContainText('Reenviada');
  await toast.getByRole('button', { name: 'Ver comprovante' }).click();
  await expect(page.locator('dialog', { has: page.locator('#ttl') })).toBeVisible();
});

test('an unknown address has its own page', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toBeVisible();
});
