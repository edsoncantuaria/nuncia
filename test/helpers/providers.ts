/** Double of the provider APIs: answers by address and records every call. */
import type { World } from './app';

export interface ProviderCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}

type Answer = (call: ProviderCall) => unknown;

const HOSTS = ['api.stripe.com', 'api.mercadopago.com', 'graph.facebook.com'];

export function doubleProviders(world: World, answer: Answer) {
  const calls: ProviderCall[] = [];
  const next = world.services.fetch;
  world.services.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!HOSTS.includes(new URL(url).hostname)) return next(input, init);
    const call = {
      url,
      method: init?.method ?? 'GET',
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: String(init?.body ?? ''),
    };
    calls.push(call);
    const result = answer(call);
    return result instanceof Response ? result : Response.json(result);
  }) as typeof fetch;
  return calls;
}
