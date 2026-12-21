/** The HTTP side of one attempt: signs the stored body and records what the destination answered. */
import { signatureHeader } from '../domain/signing';
import { TIMEOUT_MS } from '../domain/retry';
import type { Services } from '../env';

export const BODY_LIMIT = 2000;
const KEPT_HEADERS = ['content-type', 'retry-after', 'x-request-id', 'server', 'date'];

export interface Sent {
  at: number;
  code: number;
  durationMs: number;
  signature: string;
  responseHeaders: string;
  responseBody: string;
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  while (text.length < BODY_LIMIT) {
    const chunk = await reader.read();
    if (chunk.done) return text;
    text += decoder.decode(chunk.value, { stream: true });
  }
  await reader.cancel();
  return text.slice(0, BODY_LIMIT);
}

export interface Request {
  url: string;
  id: string;
  body: string;
  secrets: string[];
}

/** A status of 0 means no HTTP answer at all: refused, unreachable or timed out. */
export async function send(services: Services, request: Request): Promise<Sent> {
  const at = services.now();
  const timestamp = Math.floor(at / 1000);
  const signature = await signatureHeader(request.secrets, request.id, timestamp, request.body);
  const headers = {
    'content-type': 'application/json',
    'user-agent': 'Nuncia-Webhooks/1.0',
    'webhook-id': request.id,
    'webhook-timestamp': String(timestamp),
    'webhook-signature': signature,
  };
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const response = await services.fetch(request.url, {
      method: 'POST',
      headers,
      body: request.body,
      signal,
      redirect: 'manual',
    });
    const kept = KEPT_HEADERS.flatMap((name) => {
      const value = response.headers.get(name);
      return value ? [`${name}: ${value}`] : [];
    });
    const responseBody = await readLimited(response);
    return {
      at,
      code: response.status,
      durationMs: services.now() - at,
      signature,
      responseHeaders: kept.join('\n'),
      responseBody,
    };
  } catch (error) {
    const reason = error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'connection failed';
    return { at, code: 0, durationMs: services.now() - at, signature, responseHeaders: '', responseBody: reason };
  }
}
