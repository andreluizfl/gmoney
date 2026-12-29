import { request } from './api';

/* Languages — panel CRUD (alphabetical by name, search and status filter). */
export const fetchLanguages = (params) => request('/localization/languages/', { params });
export const createLanguage = (data) =>
  request('/localization/languages/', { method: 'POST', body: data });
export const updateLanguage = (code, data) =>
  request(`/localization/languages/${code}/`, { method: 'PATCH', body: data });
export const deleteLanguage = (code) =>
  request(`/localization/languages/${code}/`, { method: 'DELETE' });

/* Free translation providers and target languages. */
export const fetchTranslateStatus = () => request('/localization/translate/');
export const translateTexts = (body) =>
  request('/localization/translate/', { method: 'POST', body });
export const translateContent = (body) =>
  request('/localization/content/translate/', { method: 'POST', body });