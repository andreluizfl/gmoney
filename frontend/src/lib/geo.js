/* Detecção de país e idioma a partir dos metadados de navegação do usuário.
   Usado por lib/market.jsx (região de comercialização) e lib/i18n.jsx (idioma). */

/* Idioma nativo por país (ISO 3166-1 alfa-2 -> idioma). */
export const NATIVE_LANGUAGE_BY_COUNTRY = {
  // Português
  BR: 'pt', PT: 'pt', AO: 'pt', MZ: 'pt', CV: 'pt', GW: 'pt', ST: 'pt', TL: 'pt',
  // Espanhol
  AR: 'es', BO: 'es', CL: 'es', CO: 'es', CR: 'es', CU: 'es', DO: 'es', EC: 'es',
  ES: 'es', GT: 'es', HN: 'es', MX: 'es', NI: 'es', PA: 'es', PE: 'es', PY: 'es',
  SV: 'es', UY: 'es', VE: 'es', PR: 'es',
  // Inglês
  US: 'en', GB: 'en', CA: 'en', AU: 'en', NZ: 'en', IE: 'en', ZA: 'en',
};

const LANGUAGE_TO_LOCALE = { pt: 'pt-BR', es: 'es', en: 'en' };

/* Regra (a): país cujo idioma nativo não está entre as opções disponíveis -> inglês. */
export function localeForCountry(country) {
  const lang = NATIVE_LANGUAGE_BY_COUNTRY[String(country || '').toUpperCase()];
  if (!lang) return 'en';
  return LANGUAGE_TO_LOCALE[lang] || 'en';
}

/* País de origem do acesso, extraído dos metadados de navegação
   (navigator.languages -> região do primeiro idioma com região, ex.: pt-BR -> BR). */
export function detectCountryCode() {
  const langs =
    typeof navigator !== 'undefined' && navigator.languages?.length
      ? navigator.languages
      : [typeof navigator !== 'undefined' ? navigator.language : ''];

  for (const raw of langs) {
    const region = String(raw || '').split(/[-_]/)[1];
    if (region && /^[A-Za-z]{2}$/.test(region)) return region.toUpperCase();
  }
  return null;
}