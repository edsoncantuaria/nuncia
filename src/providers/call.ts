/** One authenticated JSON call to a provider API. Errors are logged without credentials. */
import type { Services } from '../env';
import { AppError } from '../lib/errors';

const TIMEOUT_MS = 10_000;

export async function providerCall<T>(
  services: Services,
  provider: string,
  url: string,
  init: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await services.fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    console.error(`${provider} unreachable`, error instanceof Error ? error.message : error);
    throw new AppError('provider_error', 502);
  }
  if (!response.ok) {
    console.error(`${provider} answered ${response.status}`, (await response.text()).slice(0, 500));
    throw new AppError('provider_error', 502);
  }
  return (await response.json()) as T;
}

/** The credential a feature needs; missing means the operator has not configured it yet. */
export function required(value: string | undefined, name: string): string {
  if (value) return value;
  console.error(`${name} is not set`);
  throw new AppError('connector_not_configured', 503);
}
