import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { request } from './api';
import { NATIVE_LANGUAGE_BY_COUNTRY, detectCountryCode } from './geo';
import { dictionaryFor, dictionaryLocales } from './uiDictionaries';

const STORAGE_KEY = 'gmoney.locale';
const FALLBACK_CODE = 'pt';

/* Cosmetic flag per language; the language list itself comes from the panel. */
const FLAGS = { pt: '🇧🇷', en: '🇺🇸', es: '🇪🇸' };

function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function writeSaved(code) {
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* browser without storage */
  }
}

function shippedOptions() {
  return dictionaryLocales().map((item) => ({
    code: item.code,
    label: item.code.toUpperCase(),
    flag: FLAGS[item.code] || '🌐',
  }));
}

function optionFromLanguage(row) {
  return {
    code: row.code,
    label: row.native_name || row.name || row.code,
    flag: FLAGS[row.code] || '🌐',
  };
}

function pick(dict, path) {
  return path.split('.').reduce((acc, part) => (acc ? acc[part] : undefined), dict);
}

function detectLocale(options, defaultCode) {
  const codes = options.map((item) => item.code);

  const saved = readSaved();
  if (saved && codes.includes(saved)) return saved;

  const country = detectCountryCode();
  const native = country ? NATIVE_LANGUAGE_BY_COUNTRY[country] : '';
  if (native && codes.includes(native)) {
    writeSaved(native);
    return native;
  }

  const langs =
    typeof navigator !== 'undefined' && navigator.languages?.length
      ? navigator.languages
      : [typeof navigator !== 'undefined' ? navigator.language : ''];
  for (const raw of langs) {
    const base = String(raw || '').toLowerCase().split(/[-_]/)[0];
    if (base && codes.includes(base)) {
      writeSaved(base);
      return base;
    }
  }

  const fallback = codes.includes(defaultCode) ? defaultCode : codes[0] || FALLBACK_CODE;
  writeSaved(fallback);
  return fallback;
}

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [options, setOptions] = useState(shippedOptions);
  const [defaultCode, setDefaultCode] = useState(FALLBACK_CODE);
  const [locale, setLocaleState] = useState(() => readSaved() || FALLBACK_CODE);

  /* Languages come from the panel (GET /api/catalog/). When the catalog is
     empty the shipped dictionaries keep the site working. */
  useEffect(() => {
    let alive = true;
    request('/catalog/', { auth: false })
      .then((data) => {
        if (!alive) return;
        const rows = data?.languages || [];
        const next = rows.length ? rows.map(optionFromLanguage) : shippedOptions();
        const fallback = (data?.default_language || FALLBACK_CODE).toLowerCase();
        setOptions(next);
        setDefaultCode(fallback);
        setLocaleState(detectLocale(next, fallback));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback(
    (code) => {
      if (!options.some((item) => item.code === code)) return;
      setLocaleState(code);
      writeSaved(code);
    },
    [options]
  );

  const value = useMemo(() => {
    const dict =
      dictionaryFor(locale) || dictionaryFor(defaultCode) || dictionaryFor(FALLBACK_CODE) || {};
    const base = dictionaryFor(FALLBACK_CODE) || {};

    const t = (key, vars) => {
      const found = pick(dict, key);
      const fallback = pick(base, key);
      let text =
        typeof found === 'string' ? found : typeof fallback === 'string' ? fallback : key;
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
        return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(num);
      } catch {
        return `${currency} ${num.toFixed(2)}`;
      }
    };

    return { locale, setLocale, t, formatDate, formatNumber, formatMoney, locales: options };
  }, [locale, options, setLocale, defaultCode]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n precisa estar dentro de <I18nProvider>.');
  return ctx;
}