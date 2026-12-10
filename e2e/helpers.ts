import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const STUB = 'http://127.0.0.1:28791';
export const PASSWORD = 'e2e-password-long';

let counter = 0;
export const newEmail = (): string => `e2e-${Date.now()}-${(counter += 1)}@example.test`;
export const DESTINATION_URL = `${STUB}/in/orders`;

/** A second, cookie-free context: how a visitor without a session sees the page. */
export async function anonymous(page: Page): Promise<Page> {
  const context = await page.context().browser()?.newContext();
  if (!context) throw new Error('no browser in this context');
  return context.newPage();
}

/** Tells the stub endpoint how to answer the next deliveries: [status, times] pairs. */
export async function script(request: APIRequestContext, answers: [number, number][]): Promise<void> {
  const response = await request.post(`${STUB}/_config`, { data: answers });
  expect(response.ok()).toBeTruthy();
}

export async function received(
  request: APIRequestContext,
): Promise<{ path: string; status: number; id: string; signature: string; body: string }[]> {
  return (await (await request.get(`${STUB}/_received`)).json()) as never;
}

export async function emails(request: APIRequestContext): Promise<{ to: string; subject: string; text: string }[]> {
  return (await (await request.get(`${STUB}/_emails`)).json()) as never;
}

export async function resetStub(request: APIRequestContext): Promise<void> {
  await request.get(`${STUB}/_reset`);
}

/** Registers through the real form and lands on the timetable. */
export async function register(page: Page, email = newEmail(), name = 'Ana Duarte'): Promise<string> {
  await page.goto('/register.html');
  await page.fill('#name', name);
  await page.fill('#email', email);
  await page.fill('#newpass', PASSWORD);
  await page.click('.arrival .btn');
  await page.waitForURL(/\/timetable/);
  return email;
}

export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/signin.html');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('.arrival .btn');
  await page.waitForURL(/\/timetable/);
}

export async function signOut(page: Page): Promise<void> {
  await page.goto('/account.html');
  await page.click('#signout');
  await page.waitForURL((url) => !url.pathname.startsWith('/account'));
  await page.goto('/signin.html');
}

/** Adds a destination through the form and closes the secret dialog. */
export async function addDestination(page: Page, name: string, url: string, type: string): Promise<void> {
  await page.goto('/destinations.html');
  await page.click('#add');
  const form = page.locator('dialog', { has: page.locator('#f-name') });
  await form.locator('#f-name').fill(name);
  await form.locator('#f-url').fill(url);
  await form.locator(`input[name=type][value="${type}"]`).check();
  await form.locator('.actions .btn').click();
  // The secret opens a second dialog while the form one closes; target by content.
  const secret = page.locator('dialog', { has: page.locator('#secret') });
  await expect(secret.locator('#secret')).toBeVisible();
  await secret.locator('[data-cancel]').click();
  await expect(page.locator('li', { hasText: name })).toBeVisible();
}

/** Sends the test event from the timetable and waits for the row of that type. */
export async function sendTest(page: Page, type: string): Promise<void> {
  await page.goto('/timetable.html');
  const send = page.locator('#send');
  if (await send.count()) await send.click();
  else await page.click('#first');
  const dialog = page.locator('dialog');
  await dialog.locator('.actions .btn').click();
  await expect(page.locator('.row-btn', { hasText: type })).toBeVisible({ timeout: 15_000 });
}

/** The cron trigger of wrangler dev, which runs the same due-delivery sweep as production. */
export async function runSchedule(request: APIRequestContext): Promise<void> {
  const response = await request.get('/__scheduled?cron=*+*+*+*+*');
  expect(response.ok()).toBeTruthy();
}
