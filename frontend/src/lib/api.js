const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
const MEDIA_BASE = (
  import.meta.env.VITE_MEDIA_URL || API_URL.replace(/\/api$/, '')
).replace(/\/+$/, '');
const TOKEN_KEY = 'gmoney.token';
const LOCALE_KEY = 'gmoney.locale';
const MARKET_KEY = 'gmoney.market';

export const UNAUTHORIZED_EVENT = 'gmoney:unauthorized';
export const MARKET_CHANGED_EVENT = 'gmoney:market-changed';

export class ApiError extends Error {
  constructor(message, status = 0, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export function getLocale() {
  return localStorage.getItem(LOCALE_KEY) || 'pt-BR';
}

/* No country default in the code: the value is what the visitor chose (or
   what the Markets section registered). Empty means "send no X-Market". */
export function getMarket() {
  return localStorage.getItem(MARKET_KEY) || '';
}

export function mediaUrl(name) {
  if (!name) return '';
  if (/^(https?:)?\/\//i.test(name) || String(name).startsWith('data:')) return name;
  return `${MEDIA_BASE}/media/${String(name).replace(/^\/+/, '')}`;
}

function buildQuery(params) {
  if (!params) return '';
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return;
    sp.append(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

function firstMessage(data) {
  if (!data) return '';
  if (typeof data === 'string') return data;
  if (Array.isArray(data)) return data.map(firstMessage).filter(Boolean).join(' ');
  if (typeof data === 'object') {
    if (typeof data.detail === 'string') return data.detail;
    return Object.values(data).map(firstMessage).filter(Boolean).join(' ');
  }
  return '';
}

export async function request(path, { method = 'GET', body, params, auth = true } = {}) {
  const token = getToken();
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;

  const headers = {
    Accept: 'application/json',
    'Accept-Language': getLocale(),
  };
  /* The header only goes out when there is a market to declare; the backend
     then resolves the region from its own default. */
  const market = getMarket();
  if (market) headers['X-Market'] = market;
  if (!isForm && body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && token) headers.Authorization = `Token ${token}`;

  let res;
  try {
    res = await fetch(`${API_URL}${path}${buildQuery(params)}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      'Não foi possível falar com o servidor. Verifique se o backend está rodando.',
      0,
      null
    );
  }

  if (res.status === 204) return null;

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    if (res.status === 401 && auth) {
      clearToken();
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    throw new ApiError(firstMessage(data) || `Erro ${res.status}`, res.status, data);
  }

  return data;
}