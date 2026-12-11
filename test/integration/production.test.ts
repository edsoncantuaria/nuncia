/** What a deployment must never do: claim success without mail, or run without its key. */
import { afterEach, describe, expect, it } from 'vitest';
import { createWorld, signUp, type World } from '../helpers/app';

let world: World;
afterEach(async () => {
  await world.close();
});

describe('mail failures are visible', () => {
  it('answers recovery with 503 when the server refuses, for known and unknown addresses alike', async () => {
    world = await createWorld();
    await signUp(world);
    world.mailUp = false;
    for (const email of ['ana@studio.test', 'nobody@studio.test']) {
      const response = await world.request('POST', '/api/auth/recover', { email });
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: 'mail_unavailable' });
    }
  });

  it('adds nobody and returns no link when an invitation cannot be mailed', async () => {
    world = await createWorld();
    const ana = await signUp(world);
    world.mailUp = false;
    const invite = await ana.call('POST', '/api/members', { name: 'Bruno', email: 'b@studio.test', role: 'viewer' });
    expect(invite.status).toBe(503);
    expect(JSON.stringify(invite.body)).not.toContain('recover#');
    expect((await ana.call<unknown[]>('GET', '/api/members')).body).toHaveLength(1);
  });

  it('does not accept a quote request nobody would receive', async () => {
    world = await createWorld();
    const response = await world.request('POST', '/api/quote', {
      name: 'Ana',
      email: 'a@b.test',
      what: 'Connect my store to the billing system.',
    });
    expect(response.status).toBe(503);
  });
});

describe('configuration', () => {
  it.each([{ DATA_KEY: '' }, { DATA_KEY: 'short' }, { APP_URL: '' }])('refuses to serve with %o', async (env) => {
    world = await createWorld(env);
    const response = await world.request('POST', '/api/auth/register', {});
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'not_configured' });
  });
});
