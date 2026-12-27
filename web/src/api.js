// Small wrapper around fetch: JSON in, JSON out, readable errors.

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status; // 0 = the server couldn't be reached
  }
}

export async function api(path, { method = 'GET', body, token, signal } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && token) {
    // The login has expired. auth.jsx hears this and logs the fan out, wherever it happened.
    window.dispatchEvent(new CustomEvent('login-expired', { detail: { token, asked: method !== 'GET' } }));
    throw new ApiError('Your login has expired. Please log in again.', 401);
  }
  if (!res.ok || data === null) {
    throw new ApiError(data?.error ?? 'Something went wrong on our side. Try again in a moment.', res.status);
  }
  return data;
}
