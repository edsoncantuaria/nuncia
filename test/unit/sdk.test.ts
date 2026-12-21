import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { newSigningSecret, signatureHeader } from '../../src/domain/signing';
import { verify } from '../../sdk/typescript/index';

const body = '{"type":"order.created"}';
const timestamp = 1_796_000_000;
const now = () => timestamp * 1000;

async function request() {
  const secret = newSigningSecret();
  const headers = {
    'webhook-id': 'msg_1',
    'webhook-timestamp': String(timestamp),
    'webhook-signature': await signatureHeader([newSigningSecret(), secret], 'msg_1', timestamp, body),
  };
  return { secret, headers };
}

describe('TypeScript SDK', () => {
  it('accepts a valid request, including during rotation', async () => {
    const { secret, headers } = await request();
    await expect(verify(body, headers, secret, { now })).resolves.toEqual({ type: 'order.created' });
  });

  it('rejects a changed body, a wrong secret, an old timestamp and missing headers', async () => {
    const { secret, headers } = await request();
    await expect(verify(`${body} `, headers, secret, { now })).rejects.toThrow('bad signature');
    await expect(verify(body, headers, newSigningSecret(), { now })).rejects.toThrow('bad signature');
    await expect(verify(body, headers, secret, { now: () => now() + 301_000 })).rejects.toThrow('old timestamp');
    await expect(verify(body, {}, secret, { now })).rejects.toThrow('missing header');
  });
});

const python = spawnSync('python3', ['--version']).status === 0;

describe.skipIf(!python)('Python example', () => {
  const run = (headers: Record<string, string>, secret: string, sent: string) => {
    const code = [
      'import json, sys',
      'sys.path.insert(0, "sdk/python")',
      'from nuncia_verify import verify',
      'd = json.load(sys.stdin)',
      'verify(d["body"].encode(), d["headers"], d["secret"], now=d["now"])',
    ].join('\n');
    const input = JSON.stringify({ body: sent, headers, secret, now: timestamp });
    return spawnSync('python3', ['-I', '-B', '-c', code], { input }).status;
  };

  it('agrees with the server signature', async () => {
    const { secret, headers } = await request();
    expect(run(headers, secret, body)).toBe(0);
    expect(run(headers, secret, `${body} `)).toBe(1);
  });
});
