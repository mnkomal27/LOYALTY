// Memory-only auth token store (never persisted in localStorage/sessionStorage)
const tokenStore: Record<string, string | null> = {
  admin: null,
  business: null,
  staff: null,
  customer: null,
};

export type TokenScope = 'admin' | 'business' | 'staff' | 'customer';

export function setAuthToken(scope: TokenScope, token: string | null): void {
  tokenStore[scope] = token;
}

export function getAuthToken(scope: TokenScope): string | null {
  return tokenStore[scope];
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T = unknown>(
  url: string,
  options: RequestInit = {},
  scope?: TokenScope,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (scope) {
    const token = tokenStore[scope];
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const timeoutController = options.signal ? null : new AbortController();
  const timeoutId = timeoutController
    ? window.setTimeout(() => timeoutController.abort(), 20_000)
    : null;

  let resp: Response;
  try {
    resp = await fetch(url, {
      ...options,
      headers,
      signal: options.signal ?? timeoutController?.signal,
    });
  } catch (err) {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    throw new ApiError(
      isAbort
        ? 'The server took too long to respond. Please try again.'
        : 'Unable to reach the server. Check your internet connection and retry.',
      isAbort ? 408 : 0,
    );
  }
  if (timeoutId !== null) window.clearTimeout(timeoutId);

  const text = await resp.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { raw: text };
  }

  if (!resp.ok) {
    const msg =
      typeof data.error === 'string'
        ? data.error
        : resp.status === 404
          ? 'Backend API route not found (404). Make sure the serverless API (/api) and database environment variables are deployed on your host.'
          : `Request failed (${resp.status})`;
    throw new ApiError(msg, resp.status, data);
  }
  return data as T;
}

export async function downloadAuthenticatedCsv(
  url: string,
  filename: string,
  scope: TokenScope,
): Promise<void> {
  const headers = new Headers();
  const token = tokenStore[scope];
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    throw new Error('Unable to export CSV file.');
  }
  const blob = await resp.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(input: string | Date | null | undefined): string {
  if (!input) return '—';
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(input: string | Date | null | undefined): string {
  if (!input) return '—';
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `idk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
