import { request } from './api';

export function fetchHome() {
  return request('/home/');
}