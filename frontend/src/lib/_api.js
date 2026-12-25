const BASE = import.meta.env.VITE_API_URL ?? '/api';

export async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Accept: 'application/json' },
    ...options,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message =
      body.detail ||
      Object.values(body).flat().join(' ') ||
      `Erro ${res.status}`;
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }

  return res.status === 204 ? null : res.json();
}