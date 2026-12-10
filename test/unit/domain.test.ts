import { describe, expect, it } from 'vitest';
import { CONNECTORS, findConnector } from '../../src/domain/connectors';
import { toCsv } from '../../src/domain/csv';
import { BACKOFF, decide, MAX_ATTEMPTS } from '../../src/domain/retry';
import { can } from '../../src/domain/roles';
import { isAllowedDestination } from '../../src/domain/url-guard';
import { seal, unseal } from '../../src/lib/crypto';

describe('retry schedule', () => {
  it('waits longer after each failure and ends on the last one', () => {
    expect(decide(500, 1, 0)).toEqual({ status: 'retrying', nextAt: BACKOFF[0] });
    expect(decide(0, MAX_ATTEMPTS - 1, 0)).toEqual({ status: 'retrying', nextAt: BACKOFF.at(-1) });
    expect(decide(500, MAX_ATTEMPTS, 0).status).toBe('failed');
  });
});

describe('destination guard', () => {
  it.each([
    'https://10.0.0.1',
    'https://172.20.1.1',
    'https://169.254.169.254/latest',
    'https://[::1]/',
    'https://api.internal/x',
    'https://user:pass@example.com',
    'https://intranet',
    'ftp://example.com',
    'nonsense',
  ])('refuses %s', (url) => {
    expect(isAllowedDestination(url)).toBe(false);
  });

  it('allows public https, and local http only when explicitly enabled', () => {
    expect(isAllowedDestination('https://api.example.com/hooks')).toBe(true);
    expect(isAllowedDestination('http://127.0.0.1:9/x', true)).toBe(true);
  });
});

describe('connector contracts', () => {
  it.each(CONNECTORS.map((c) => [c.id, c] as const))('%s reads its own sample', (_id, connector) => {
    expect(connector.read(connector.sample)).not.toBeNull();
  });

  it('refuses a payload with a missing field', () => {
    expect(findConnector('pix')?.read({ pix: [{ txid: 'a' }] })).toBeNull();
    expect(findConnector('stripe')?.read(null)).toBeNull();
  });
});

describe('exports and permissions', () => {
  it('neutralises spreadsheet formulas and quotes', () => {
    expect(toCsv([{ a: '=1+1', b: 'say "hi"' }], ['a', 'b'])).toBe('a,b\n"\'=1+1","say ""hi"""\n');
  });

  it('grants by role', () => {
    expect([can('owner', 'manage'), can('operator', 'manage'), can('operator', 'send'), can('viewer', 'send')]).toEqual(
      [true, false, true, false],
    );
  });

  it('seals secrets so they only open with the same key', async () => {
    const sealed = await seal('whsec_abc', 'key-one');
    expect(await unseal(sealed, 'key-one')).toBe('whsec_abc');
    await expect(unseal(sealed, 'key-two')).rejects.toThrow();
  });
});
