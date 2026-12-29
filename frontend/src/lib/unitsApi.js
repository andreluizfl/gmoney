import { request } from './api';

/* The unit catalog is immutable at runtime: one fetch per session. */
let catalogPromise = null;

export function fetchUnitCatalog({ force = false } = {}) {
  if (!catalogPromise || force) {
    catalogPromise = request('/localization/units/').catch((err) => {
      catalogPromise = null;
      throw err;
    });
  }
  return catalogPromise;
}

/*
 * Validates and converts a value. The backend is the source of truth:
 *   200 -> { text, unit, symbol, converted, values, rate }
 *   400 -> ApiError with the ready-made message
 * Without `region`, the country comes from the X-Market header api.js sends.
 */
export function convertValue({ unit, value, region = '' }) {
  return request('/localization/units/convert/', {
    method: 'POST',
    body: { unit, value, region },
    auth: false,
  });
}