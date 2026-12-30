export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly fields: Record<string, string> = {},
  ) {
    super(code);
  }
}

/** JSON call to the API. An expired session goes back to the sign-in page. */
export async function api<T = unknown>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      signal,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('network', 0);
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: string; fields?: Record<string, string> };
  signal?.throwIfAborted();
  if (response.ok) return data;
  if (data.error === 'signed_out') location.assign('/signin');
  throw new ApiError(data.error ?? 'unexpected', response.status, data.fields);
}

/** Each call cancels the previous request of the same kind, so a slow old answer cannot overwrite a newer one. */
export function latest(): () => AbortSignal {
  let controller: AbortController | undefined;
  return () => {
    controller?.abort();
    controller = new AbortController();
    return controller.signal;
  };
}

export const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError';
