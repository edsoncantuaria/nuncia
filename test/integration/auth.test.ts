import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { client, createWorld, signUp, type World } from '../helpers/app';

let world: World;
beforeEach(async () => {
  world = await createWorld();
});
afterEach(async () => {
  await world.close();
});

const login = (password: string, email = 'ana@studio.test') =>
  world.request('POST', '/api/auth/login', { email, password });
const tokenIn = (text: string) => /#([0-9a-f]+)/.exec(text)?.[1] ?? '';

describe('account creation and sign in', () => {
  it('creates a workspace and opens a session', async () => {
    const ana = await signUp(world);
    const session = await ana.call('GET', '/api/auth/session');
    expect(session.body).toMatchObject({ email: 'ana@studio.test', role: 'owner' });
  });

  it('rejects a short password, a bad address and a repeated address', async () => {
    const bad = await world.request('POST', '/api/auth/register', { name: 'A', email: 'nope', password: 'short' });
    expect(await bad.json()).toMatchObject({
      fields: { name: 'name_short', email: 'email_invalid', password: 'password_short' },
    });
    await signUp(world);
    const again = await world.request('POST', '/api/auth/register', {
      name: 'Ana',
      email: 'ANA@studio.test',
      password: 'a-long-password',
    });
    expect(again.status).toBe(409);
  });

  it('answers a wrong password and an unknown address the same way', async () => {
    await signUp(world);
    const wrong = await login('another-password');
    const unknown = await login('another-password', 'nobody@studio.test');
    expect([wrong.status, await wrong.json()]).toEqual([unknown.status, await unknown.json()]);
  });

  it('limits repeated sign-in attempts and opens again after the window', async () => {
    await signUp(world);
    for (let i = 0; i < 8; i += 1) await login('wrong-password');
    expect((await login('a-long-password')).status).toBe(429);
    world.time += 16 * 60_000;
    expect((await login('a-long-password')).status).toBe(200);
  });

  it('ends the session on sign out', async () => {
    const ana = await signUp(world);
    await ana.call('POST', '/api/auth/logout', {});
    expect((await ana.call('GET', '/api/auth/session')).status).toBe(401);
  });

  it('refuses a cross-origin write', async () => {
    const response = await world.request(
      'POST',
      '/api/auth/login',
      {},
      { origin: 'https://evil.test', host: 'nuncia.test' },
    );
    expect(response.status).toBe(403);
  });

  it('refuses a body that is not JSON or is too large', async () => {
    expect((await world.request('POST', '/api/auth/login', '{')).status).toBe(400);
    expect((await world.request('POST', '/api/auth/login', 'x'.repeat(70_000))).status).toBe(413);
  });
});

describe('password recovery', () => {
  const recover = (email = 'ana@studio.test') => world.request('POST', '/api/auth/recover', { email, lang: 'pt' });
  const reset = (token: string) =>
    world.request('POST', '/api/auth/reset', { token, password: 'a-brand-new-password' });

  it('mails a link that works exactly once and signs other sessions out', async () => {
    const ana = await signUp(world);
    await recover();
    const token = tokenIn(world.mails[0]?.text ?? '');
    expect(world.mails[0]?.subject).toContain('senha');
    expect((await reset(token)).status).toBe(200);
    expect((await reset(token)).status).toBe(410);
    expect((await ana.call('GET', '/api/auth/session')).status).toBe(401);
    expect((await login('a-brand-new-password')).status).toBe(200);
  });

  it('expires after 30 minutes', async () => {
    await signUp(world);
    await recover();
    world.time += 31 * 60_000;
    expect((await reset(tokenIn(world.mails[0]?.text ?? ''))).status).toBe(410);
  });

  it('does not reveal whether an address exists', async () => {
    const response = await recover('nobody@studio.test');
    expect(response.status).toBe(200);
    expect(world.mails).toHaveLength(0);
  });

  it('says so when the server has no mail configured', async () => {
    const silent = await createWorld({ MAIL_HOST: '' });
    const response = await silent.request('POST', '/api/auth/recover', { email: 'ana@studio.test' });
    expect(response.status).toBe(503);
    await silent.close();
  });
});

describe('app pages', () => {
  it('sends visitors to the sign-in page', async () => {
    const response = await world.request('GET', '/timetable');
    expect(response.headers.get('location')).toBe('/signin');
  });

  it('serves them to a signed-in person with security headers', async () => {
    const ana = await signUp(world);
    const response = await world.request('GET', '/timetable', undefined, { cookie: ana.cookie });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('treats a forged cookie as signed out', async () => {
    const forged = client(world, 'nuncia_session=forged');
    expect((await forged.call('GET', '/api/timetable')).status).toBe(401);
  });
});
