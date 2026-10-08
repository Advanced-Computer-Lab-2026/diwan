// Talks to the Diwan backend. Every service file uses apiRequest instead of calling fetch itself.
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5001/api';



export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
    const response = await fetch(`${API_URL}${path}`, {
    method,
    signal,
    credentials: 'include',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  // Some responses have no JSON body, so a failed parse just means "no data"
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw Object.assign(new Error(data?.message ?? 'Request failed'), {
      status: response.status,
      errors: data?.errors ?? [],
    });
  }
  return data;
}