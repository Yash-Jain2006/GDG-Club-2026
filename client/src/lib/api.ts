import type { UploadKind } from '@shared/schemas';

export interface ApiIssue {
  path: (string | number)[];
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues: ApiIssue[];

  constructor(status: number, code: string, message: string, issues: ApiIssue[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.issues = issues;
  }

  issueFor(key: string): string | undefined {
    return this.issues.find((issue) => issue.path.join('.') === key)?.message;
  }
}

let token: string | null = null;
let pending: Promise<string> | null = null;

export function setCsrfToken(value: string | null): void {
  token = value;
  pending = null;
}

async function loadToken(): Promise<string> {
  const res = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
  if (!res.ok) throw new ApiError(res.status, 'CSRF_UNAVAILABLE', 'Could not start a session. Reload the page and try again.');
  token = ((await res.json()) as { token: string }).token;
  return token;
}

function ensureToken(): Promise<string> {
  if (token) return Promise.resolve(token);
  pending ??= loadToken().finally(() => {
    pending = null;
  });
  return pending;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (method !== 'GET' && method !== 'HEAD') headers.set('X-CSRF-Token', await ensureToken());
  return fetch(path, { ...init, method, headers, credentials: 'same-origin' });
}

interface ErrorBody {
  error?: { code?: string; message?: string; issues?: ApiIssue[] };
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init);
  if (res.status === 403) {
    const body = (await res.clone().json().catch(() => null)) as ErrorBody | null;
    if (body?.error?.code === 'CSRF_INVALID') {
      token = null;
      res = await send(path, init);
    }
  }
  if (!res.ok) {
    if (res.status === 401 && path.startsWith('/api/admin')) window.dispatchEvent(new Event('tv:unauthorized'));
    const body = (await res.json().catch(() => null)) as ErrorBody | null;
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'REQUEST_FAILED',
      body?.error?.message ?? `The request failed (${res.status}).`,
      body?.error?.issues ?? [],
    );
  }
  return (await res.json()) as T;
}

export function uploadImage(kind: UploadKind, file: File): Promise<{ path: string; mime: string; bytes: number }> {
  const body = new FormData();
  body.append('file', file);
  return api(`/api/admin/uploads/${kind}`, { method: 'POST', body });
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}
