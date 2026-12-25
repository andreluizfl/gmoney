import { request } from '@/lib/api';

export function fetchSegments() {
  return request('/segments/');
}

export function fetchProducts({ q = '', segmento = '' } = {}) {
  const params = new URLSearchParams();
  if (segmento) params.set('segmento', segmento);
  if (q.trim()) params.set('q', q.trim());

  const query = params.toString();
  return request(`/products/${query ? `?${query}` : ''}`);
}

export function fetchProduct(id) {
  return request(`/products/${id}/`);
}

export function productImageUrl(filename) {
  if (!filename) return null;
  if (typeof filename === 'object') return filename.url ?? null;
  if (filename.startsWith('http')) return filename;
  return `/media/${filename}`;
}

export function productImageUrls(product) {
  const images = Array.isArray(product?.images) ? product.images : [];
  return images.map(productImageUrl).filter(Boolean);
}

export function groupByBrand(list) {
  const map = new Map();

  list.forEach((product) => {
    const key = product.marca || 'Outros';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(product);
  });

  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}