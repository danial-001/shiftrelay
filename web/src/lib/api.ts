// Typed fetch client: same origin, session cookie, CSRF header on unsafe methods, one error shape.
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public field?: string,
  ) {
    super(message);
  }
}

let csrfReady: Promise<void> | null = null;
// The token from /api/csrf's body. Used only until the browser exposes the cookie: WebKit can resolve the
// fetch before document.cookie shows the new csrftoken, and the first POST would then go without one.
let csrfFromBody = '';

function readCookie(name: string): string {
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : '';
}

async function ensureCsrf(): Promise<void> {
  if (readCookie('csrftoken')) return;
  csrfReady ??= fetch('/api/csrf', { credentials: 'same-origin' })
    .then((r) => r.json() as Promise<{ csrf?: string }>)
    .then((d) => {
      csrfFromBody = d.csrf ?? '';
    })
    .catch(() => {
      csrfReady = null;
    });
  await csrfReady;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    await ensureCsrf();
    headers['Content-Type'] = 'application/json';
    headers['X-CSRFToken'] = readCookie('csrftoken') || csrfFromBody;
  }
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, 'offline', "Can't reach ShiftRelay. Check the connection and try again.");
  }
  const data: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as { error?: { code: string; message: string; field?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'error', err?.message ?? 'Something went wrong. Try again.', err?.field);
  }
  return data as T;
}

export const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });
export const put = <T>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body });
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });
export const del = <T>(path: string, body: unknown) => api<T>(path, { method: 'DELETE', body });
