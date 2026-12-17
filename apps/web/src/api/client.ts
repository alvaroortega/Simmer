import type { components } from './schema';

type ValidationErrorItem = components['schemas']['ValidationError'];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly validationErrors: ValidationErrorItem[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const API_BASE = '/api';

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

async function readDetail(res: Response): Promise<unknown> {
  try {
    return ((await res.json()) as { detail?: unknown }).detail;
  } catch {
    return undefined;
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  const detail = await readDetail(res);
  if (Array.isArray(detail)) {
    return new ApiError(res.status, 'Validation failed', detail as ValidationErrorItem[]);
  }
  const message = typeof detail === 'string' ? detail : `Request failed (HTTP ${res.status})`;
  return new ApiError(res.status, message);
}
