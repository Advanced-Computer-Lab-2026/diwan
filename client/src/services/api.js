export class ApiError extends Error {
  // errors: the server's list of reasons, when it sends one (e.g. why an offering can't be published)
  constructor(message, status, errors = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

export async function request(path, { body, expireSession = true, ...options } = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'include',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (options.signal?.aborted) throw new DOMException('Request aborted', 'AbortError');
  if (!response.ok) {
    if (response.status === 401 && expireSession) window.dispatchEvent(new Event('diwan:session-expired'));
    throw new ApiError(data?.message || `Request failed (${response.status}).`, response.status, Array.isArray(data?.errors) ? data.errors : []);
  }
  if (data === null) throw new ApiError('The server returned an invalid response.', 502);
  return data;
}
