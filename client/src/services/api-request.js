const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5001/api';

// Calls the real API with the login cookie. The API answers errors with { message },
// which becomes a thrown Error carrying the HTTP status.
export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.message || 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }
  return body;
}

export function signInToDatabase(email, password) {
  return apiRequest('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
}
