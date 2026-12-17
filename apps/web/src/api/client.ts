import type { components } from './schema';

type ValidationErrorItem = components['schemas']['ValidationError'];

/** A non-2xx response from the API. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Field-level errors from a 422 response, if any. */
    readonly validationErrors: ValidationErrorItem[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// The Vite dev server proxies /api to the backend (see vite.config.mts).
const API_BASE = '/api';

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

async function toApiError(res: Response): Promise<ApiError> {
  let detail: unknown;
  try {
    detail = ((await res.json()) as { detail?: unknown }).detail;
  } catch {
    // Not JSON (e.g. the proxy's own error page); fall back to the status.
  }

  if (Array.isArray(detail)) {
    return new ApiError(res.status, 'Validation failed', detail as ValidationErrorItem[]);
  }
  return new ApiError(
    res.status,
    typeof detail === 'string' ? detail : `Request failed (HTTP ${res.status})`,
  );
}
