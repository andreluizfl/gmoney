const BASE = import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'gmoney_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(key) {
  if (key) localStorage.setItem(TOKEN_KEY, key);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  const token = getToken();

  if (body) headers['Content-Type'] = 'application/json';
  if (auth && token) headers.Authorization = `Token ${token}`;

  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail =
      data?.detail ||
      data?.non_field_errors?.[0] ||
      Object.values(data || {}).flat()[0] ||
      'Não foi possível completar a requisição.';

    const error = new Error(typeof detail === 'string' ? detail : 'Erro na requisição.');
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export async function login(username, password) {
  const data = await apiFetch('/auth/login/', {
    method: 'POST',
    body: { username, password },
    auth: false,
  });

  if (!data?.key) {
    throw new Error('O servidor respondeu sem token.');
  }

  setToken(data.key);
  return data.key;
}

export function fetchUser() {
  return apiFetch('/auth/user/');
}

export async function logout() {
  try {
    await apiFetch('/auth/logout/', { method: 'POST' });
  } finally {
    setToken(null);
  }
}