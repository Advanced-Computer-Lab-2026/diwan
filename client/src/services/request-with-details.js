import { ApiError } from './api.js';

// Same rules as request() in api.js, but keeps the server's `code` and `details`,
// which the catalogue and term forms use for field errors and CSV row errors.
// A string body is sent as-is, so the caller sets its Content-Type.
export async function requestWithDetails(path, { body, headers, ...options } = {}) {
  const isText = typeof body === 'string';
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'include',
    headers: { ...(body !== undefined && !isText ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body !== undefined ? { body: isText ? body : JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event('diwan:session-expired'));
    const error = new ApiError(data?.message || `Request failed (${response.status}).`, response.status);
    error.code = data?.code;
    error.details = data?.details;
    throw error;
  }
  if (data === null) throw new ApiError('The server returned an invalid response.', 502);
  return data;
}
