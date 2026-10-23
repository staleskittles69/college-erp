// Errors a service can throw to end a request with a specific status. route() turns them into
// `{ error: message, ...extra }` JSON responses; anything else becomes a logged 500.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra: Record<string, unknown> = {},
    readonly headers: Record<string, string> = {}
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (message: string, extra?: Record<string, unknown>) => new HttpError(400, message, extra);
export const unauthorized = (message = "Unauthorized") => new HttpError(401, message);
export const forbidden = (message = "Forbidden") => new HttpError(403, message);
export const notFound = (message: string) => new HttpError(404, message);
export const conflict = (message: string, extra?: Record<string, unknown>) => new HttpError(409, message, extra);

/** Throws `error` unless `condition` holds — keeps guard clauses in services to one line. */
export function ensure(condition: unknown, error: HttpError): asserts condition {
  if (!condition) throw error;
}
