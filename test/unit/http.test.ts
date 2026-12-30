import { describe, expect, it } from 'vitest';
import { clientIp, type Ctx } from '../../src/routes/http';

const context = (headers: Record<string, string>) =>
  ({ req: { header: (name: string) => headers[name] } }) as unknown as Ctx;

describe('clientIp', () => {
  it('prefers the address Cloudflare reports', () => {
    const c = context({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' });
    expect(clientIp(c)).toBe('203.0.113.7');
  });

  it('takes the right-most forwarded hop, ignoring what the client prepended', () => {
    expect(clientIp(context({ 'x-forwarded-for': '10.0.0.1, 192.0.2.9 , 198.51.100.4' }))).toBe('198.51.100.4');
  });

  it('falls back to local only when nothing is reported', () => {
    expect(clientIp(context({}))).toBe('local');
    expect(clientIp(context({ 'x-forwarded-for': ' , ' }))).toBe('local');
  });
});
