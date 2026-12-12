import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { register, STUB } from './helpers';

const LIMITS = { destinations: 3, members: 2, apiKeys: 2, events: 1000 };

/** The server of this suite has no billing, so the browser is given the answers of one that has. */
const BILLING = {
  enabled: true,
  currency: 'brl',
  providers: ['stripe', 'mercado-pago'],
  plan: 'free',
  until: null,
  limits: LIMITS,
  usage: { destinations: 1, members: 1, apiKeys: 0, events: 4 },
  plans: [{ id: 'studio', priceCents: 120000, limits: { destinations: 20, members: 10, apiKeys: 10, events: 50000 } }],
  orders: [{ id: 'ord_1', plan: 'studio', totalCents: 120000, paidCents: 50000, currency: 'brl', status: 'open' }],
};

test('without billing the account page shows no plan section', async ({ page }) => {
  await register(page);
  await page.goto('/account.html');
  await expect(page.locator('#people li').first()).toBeVisible();
  await expect(page.locator('#h-plan')).toHaveCount(0);
});

test('the balance of a plan can be paid in card instalments', async ({ page }) => {
  await register(page);
  let sent: unknown;
  await page.route('**/api/billing', (route) => route.fulfill({ json: BILLING }));
  await page.route('**/api/billing/checkout', (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { url: `${STUB}/_health` } });
  });
  await page.goto('/account.html');
  await expect(page.locator('#plans')).toContainText('Pay the rest');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  expect(await page.evaluate('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0);
  await page.click('[data-plan="studio"]');
  const dialog = page.locator('dialog');
  await expect(dialog.locator('#f-amount')).toHaveValue('700.00');
  await dialog.locator('.field:has(#installments) .ui-select-btn').click();
  await dialog.getByRole('option', { name: /6/ }).click();
  await dialog.locator('.actions .btn').click();
  await page.waitForURL(`${STUB}/_health`);
  expect(sent).toEqual({ plan: 'studio', provider: 'stripe', installments: 6, amountCents: 70000 });
});
