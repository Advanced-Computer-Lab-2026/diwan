// One place for talking to the Express server. The login cookie is sent with every request.
// Set VITE_API_URL in client/.env if the server does not run on http://127.0.0.1:5001.
const API_URL = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:5001';

// Errors carry the server's status and, when it sends one, its list of reasons.
export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      signal,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw Object.assign(new Error('Could not reach the server. Check that it is running and try again.'), { status: 0 });
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(new Error(data?.message || 'The request failed. Please try again.'), {
      status: response.status,
      errors: data?.errors,
    });
  }
  return data;
}
