import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addDestination, DESTINATION_URL, register, sendTest } from './helpers';

test('account and sign out live in the account menu, not in the main navigation', async ({ page }) => {
  await register(page);
  const nav = page.locator('#nav');
  await expect(nav.locator('a')).toHaveCount(4);
  await expect(nav.locator('a[href="/account"]')).toHaveCount(0);

  const button = page.locator('[data-account]');
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('menuitem', { name: 'Account' })).toBeFocused();
  expect((await new AxeBuilder({ page }).include('.menu').analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(button).toBeFocused();

  await button.click();
  await page.getByRole('menuitem', { name: 'Account' }).click();
  await page.waitForURL(/\/account/);
  await expect(page.locator('#people li').first()).toBeVisible();
  await expect(page.locator('#nav a[aria-current="page"]')).toHaveCount(0);

  await page.locator('[data-account]').click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await page.goto('/timetable.html');
  await page.waitForURL(/signin/);
});

test('a dropped connection keeps the session and offers another try', async ({ page }) => {
  await register(page);
  for (const [path, api] of [
    ['/destinations.html', '**/api/destinations'],
    ['/connectors.html', '**/api/connectors'],
    ['/timetable.html', '**/api/timetable'],
    ['/account.html', '**/api/auth/session'],
  ] as const) {
    await page.route(api, (route) => route.abort());
    await page.goto(path);
    const again = page.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    await expect(page).not.toHaveURL(/signin/);
    await page.unroute(api);
    await again.click();
    await expect(again).toHaveCount(0);
  }
});

test('an open dialog or drawer locks the page scroll', async ({ page }) => {
  await register(page);
  await addDestination(page, 'Checkout', DESTINATION_URL, 'order.created');
  await sendTest(page, 'order.created');
  const overflow = (selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).overflowY);

  await page.click('#send');
  expect(await overflow('html')).toBe('hidden');
  await page.keyboard.press('Escape');
  expect(await overflow('html')).not.toBe('hidden');

  await page.click('.row-btn');
  await expect(page.locator('#drawer')).toBeVisible();
  expect(await overflow('body')).toBe('hidden');
});

test('no screen scrolls sideways', async ({ page }) => {
  const sideways = () => page.evaluate('document.documentElement.scrollWidth - innerWidth');
  for (const path of ['/', '/signin.html', '/register.html', '/recover.html']) {
    await page.goto(path);
    await expect(page.locator('#main h1').first()).toBeVisible();
    expect(await sideways(), path).toBeLessThanOrEqual(0);
  }
});

test('the collapsed rail keeps every control named and reachable', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) <= 900, 'the rail only exists beside the content');
  await register(page);
  await page.getByRole('button', { name: 'Collapse menu' }).click();
  await expect(page.locator('.top-app')).toHaveCSS('width', '60px');
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible();
  await page.locator('[data-account]').click();
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeInViewport();
  await page.screenshot({ path: 'test-results/rail.png' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
