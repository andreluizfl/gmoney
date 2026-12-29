import { request } from './api';

/* Markets (regions) — panel CRUD. */
export const fetchRegions = (params) => request('/localization/regions/', { params });
export const createRegion = (data) => request('/localization/regions/', { method: 'POST', body: data });
export const updateRegion = (code, data) =>
  request(`/localization/regions/${code}/`, { method: 'PATCH', body: data });
export const deleteRegion = (code) =>
  request(`/localization/regions/${code}/`, { method: 'DELETE' });

/* World list and CLDR defaults for the country picker. */
export const fetchTerritories = (params) => request('/localization/territories/', { params });
export const fetchTerritoryDefaults = (code, params) =>
  request(`/localization/territories/${code}/`, { params });

/* Languages registered in the panel (used by the default-language select). */
export const fetchLanguages = () => request('/languages/');

/* Site default language — the block inside Settings. */
export const fetchSiteLanguage = () => request('/localization/site-language/');
export const saveSiteLanguage = (default_language) =>
  request('/localization/site-language/', {
    method: 'PATCH',
    body: { default_language },
  });