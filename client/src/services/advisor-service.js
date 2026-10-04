const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5001/api';

// Sends the auth cookie and turns the API's { error: { message, code } } shape into a thrown Error.
async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(body.error?.message || 'Something went wrong. Please try again.');
    error.status = response.status;
    error.code = body.error?.code;
    error.details = body.error?.details;
    throw error;
  }
  return body;
}

export function listAdvisors() {
  return request('/advisors?limit=100');
}

export function lookupAdvisor(email) {
  return request(`/advisors/lookup?email=${encodeURIComponent(email)}`);
}

export function addAdvisor(email) {
  return request('/advisors', { method: 'POST', body: JSON.stringify({ email }) });
}

export function removeAdvisor(email) {
  return request(`/advisors/${encodeURIComponent(email)}`, { method: 'DELETE' });
}
