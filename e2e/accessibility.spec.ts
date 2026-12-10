import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addDestination, DESTINATION_URL, register, sendTest } from './helpers';

/** The pages render through modules; wait for their own output instead of the network. */
async function settle(page: import('@playwright/test').Page, root: string): Promise<void> {
  await expect(page.locator(`${root} :first-child`).first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
  await page.waitForTimeout(300);
}

const PAGES: [string, string][] = [
  ['/signin.html', 'form'],
  ['/register.html', 'form'],
  ['/docs.html', 'main'],
  ['/index.html', 'main'],
];

for (const [path, root] of PAGES) {
  test(`the public page ${path} passes axe`, async ({ page }) => {
    await page.goto(path);
    await settle(page, root);
    const results = await new AxeBuilder({ page }).include(root).analyze();
    expect(results.violations).toEqual([]);
  });
}

test('the signed-in screens pass axe', async ({ page }) => {
  await register(page);
  await addDestination(page, 'Checkout', DESTINATION_URL, 'order.created');
  await sendTest(page, 'order.created');
  await page.click('.row-btn');
  await expect(page.locator('#drawer')).toBeVisible();

  for (const path of ['/timetable.html', '/destinations.html', '/connectors.html', '/account.html']) {
    await page.goto(path);
    await settle(page, '#main');
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  }
});
