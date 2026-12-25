import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import ptBR from '../locales/pt-BR.json';
import en from '../locales/en.json';
import es from '../locales/es.json';
import { detectCountryCode, localeForCountry } from './geo';

const LOCALES = [
  { code: 'pt-BR', label: 'Português', flag: '🇧🇷' },
  { code: 'en', label: 'English', flag: '🇺🇸' },
  { code: 'es', label: 'Español', flag: '🇪🇸' },
];

const MESSAGES = { 'pt-BR': ptBR, en, es };
const STORAGE_KEY = 'gmoney.locale';

function detectLocale() {
  /* 1. Escolha já gravada (manual ou autodetecção do 1º acesso): prevalece. */
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && MESSAGES[saved]) return saved;
  }

  /* 2. Primeiro acesso: idioma pelo país de origem (regra a — país com idioma
        nativo fora das opções disponíveis -> inglês). */
  let resolved = null;
  const country = detectCountryCode();
  if (country) resolved = localeForCountry(country);

  /* 3. Sem país identificável: idioma do navegador. */
  if (!resolved) {
    const langs =
      typeof navigator !== 'undefined' && navigator.languages?.length
        ? navigator.languages
        : [typeof navigator !== 'undefined' ? navigator.language : ''];

    for (const raw of langs) {
      const tag = String(raw || '').toLowerCase();
      if (tag.startsWith('pt')) { resolved = 'pt-BR'; break; }
      if (tag.startsWith('es')) { resolved = 'es'; break; }
      if (tag.startsWith('en')) { resolved = 'en'; break; }
    }
    if (!resolved) resolved = 'en';
  }

  /* Fixa o valor detectado de forma síncrona, antes das primeiras requisições
     (lib/api.js lê esta chave para o header Accept-Language). */
  try {
    localStorage.setItem(STORAGE_KEY, resolved);
  } catch {
    /* ignora navegador sem storage */
  }
  return resolved;
}

const I18nContext = createContext(null);

function pick(dict, path) {
  return path.split('.').reduce((acc, part) => (acc ? acc[part] : undefined), dict);
}

export function I18nProvider({ children }) {
  const [locale, setLocaleState] = useState(detectLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((code) => {
    if (!MESSAGES[code]) return;
    setLocaleState(code);
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      /* ignora navegador sem storage */
    }
  }, []);

  const value = useMemo(() => {
    const dict = MESSAGES[locale] || MESSAGES['pt-BR'];

    const t = (key, vars) => {
      const found = pick(dict, key);
      let text = typeof found === 'string' ? found : key;
      if (vars) {
        Object.entries(vars).forEach(([k, v]) => {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        });
      }
      return text;
    };

    const formatDate = (iso) => {
      if (!iso) return '';
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return String(iso).slice(0, 10);
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
    };

    const formatNumber = (value, options = {}) =>
      new Intl.NumberFormat(locale, options).format(Number(value) || 0);

    const formatMoney = (amount, currency = 'BRL') => {
      const num = Number(amount);
      if (!Number.isFinite(num)) return '';
      try {
        return new Intl.NumberFormat(locale, {
          style: 'currency',
          currency,
        }).format(num);
      } catch {
        return `${currency} ${num.toFixed(2)}`;
      }
    };

    return { locale, setLocale, t, formatDate, formatNumber, formatMoney, locales: LOCALES };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n precisa estar dentro de <I18nProvider>.');
  return ctx;
}