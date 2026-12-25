import { request } from './api';

const send = (method, data) => ({
  method,
  body: JSON.stringify(data),
});

export function listProducts() {
  return request('/products/?incluir_inativos=1');
}

export function createProduct(data) {
  return request('/products/', send('POST', data));
}

export function updateProduct(id, data) {
  return request(`/products/${id}/`, send('PATCH', data));
}

export function deleteProduct(id) {
  return request(`/products/${id}/`, { method: 'DELETE' });
}

export function listCategories() {
  return request('/categories/');
}

export function createCategory(data) {
  return request('/categories/', send('POST', data));
}

export function listStores() {
  return request('/stores/');
}

export function createStore(data) {
  return request('/stores/', send('POST', data));
}