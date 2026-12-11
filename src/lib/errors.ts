export type ErrorStatus = 400 | 401 | 402 | 403 | 404 | 409 | 410 | 413 | 429 | 502 | 503;

/** An expected failure, answered to the client as `{ error: code }`. */
export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly status: ErrorStatus = 400,
    readonly fields?: Record<string, string>,
  ) {
    super(code);
  }
}

export const notFound = () => new AppError('not_found', 404);
