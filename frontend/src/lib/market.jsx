import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { request } from './api';
import { detectCountryCode } from './geo';

/* Chave 'gmoney.market': string simples (código ISO ou 'ALL'), porque
   lib/api.js lê essa chave direto para montar o header X-Market. */
const STORAGE_KEY = 'gmoney.market';

/* Marca separada: '1' quando o valor salvo veio da autodetecção de um país
   sem região de comercialização. É o que sustenta o aviso na interface. */
const NOTICE_KEY = 'gmoney.market.notice';

/* Código sentinela de "Todos os países". Vai no header X-Market e o backend
   entende que nenhum filtro de localidade deve ser aplicado. */
export const ALL_MARKETS = 'ALL';

export const FALLBACK_MARKETS = [
  { code: 'BR', name: 'Brasil', currency: 'BRL' },
  { code: 'US', name: 'Estados Unidos', currency: 'USD' },
  { code: 'AR', name: 'Argentina', currency: 'ARS' },
  { code: 'MX', name: 'México', currency: 'MXN' },
  { code: 'ES', name: 'Espanha', currency: 'EUR' },
];

/* Opção "Todos os países" do seletor do topo. */
export const ALL_MARKETS_OPTION = {
  code: ALL_MARKETS,
  name: 'Todos os países',
  currency: '',
};

export function flagOf(code) {
  const iso = String(code || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(iso)) return '🌐';
  return String.fromCodePoint(...[...iso].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

function persist(code, notice) {
  try {
    localStorage.setItem(STORAGE_KEY, code);
    if (notice) localStorage.setItem(NOTICE_KEY, '1');
    else localStorage.removeItem(NOTICE_KEY);
  } catch {
    /* ignora navegador sem storage */
  }
}

function readSaved() {
  try {
    return {
      code: localStorage.getItem(STORAGE_KEY) || null,
      notice: localStorage.getItem(NOTICE_KEY) === '1',
    };
  } catch {
    return { code: null, notice: false };
  }
}

/* Resolve a região UMA vez e fixa o resultado no storage.
   A partir daí toda recarga lê o valor salvo e a autodetecção não roda mais. */
function resolveMarket(codes = []) {
  const { code: saved, notice } = readSaved();

  /* 1. Já existe valor salvo (escolha manual ou autodetecção do 1º acesso):
        prevalece sobre qualquer detecção. */
  if (saved) {
    if (saved === ALL_MARKETS) return { market: saved, unavailable: notice, country: null };
    if (!codes.length || codes.includes(saved)) {
      return { market: saved, unavailable: false, country: null };
    }
  }

  /* 2. Primeiro acesso (ou valor salvo que não existe mais na lista):
        autodetecta pelo país de origem e FIXA. */
  const country = detectCountryCode();

  if (country && codes.includes(country)) {
    persist(country, false);
    return { market: country, unavailable: false, country };
  }
  if (country) {
    /* País fora das regiões de comercialização -> "Todos os países" + aviso. */
    persist(ALL_MARKETS, true);
    return { market: ALL_MARKETS, unavailable: true, country };
  }

  const fallback = codes[0] || 'BR';
  persist(fallback, false);
  return { market: fallback, unavailable: false, country: null };
}

const MarketContext = createContext(null);

export function MarketProvider({ children }) {
  const [markets, setMarkets] = useState(FALLBACK_MARKETS);
  const [market, setMarketState] = useState('BR');
  const [unavailable, setUnavailable] = useState(false);
  const [country, setCountry] = useState(null);

  useEffect(() => {
    let alive = true;
    request('/markets/', { auth: false })
      .then((list) => {
        if (!alive) return;
        const mapped =
          Array.isArray(list) && list.length
            ? list.map((m) => ({ code: m.code, name: m.name, currency: m.currency }))
            : FALLBACK_MARKETS;
        setMarkets(mapped);
        const resolved = resolveMarket(mapped.map((m) => m.code));
        setMarketState(resolved.market);
        setUnavailable(resolved.unavailable);
        setCountry(resolved.country);
      })
      .catch(() => {
        if (!alive) return;
        const resolved = resolveMarket(FALLBACK_MARKETS.map((m) => m.code));
        setMarketState(resolved.market);
        setUnavailable(resolved.unavailable);
        setCountry(resolved.country);
      });
    return () => {
      alive = false;
    };
  }, []);

  const setMarket = useCallback((code) => {
    setMarketState(code);
    /* Escolha explícita do usuário: fixa o valor e encerra o aviso. */
    setUnavailable(false);
    persist(code, false);
  }, []);

  const value = useMemo(() => {
    const isAll = market === ALL_MARKETS;
    const current = isAll ? null : markets.find((m) => m.code === market) || markets[0];
    return {
      market: isAll ? ALL_MARKETS : current?.code || 'BR',
      isAll,
      currency: current?.currency || 'BRL',
      markets: markets.map((m) => ({ ...m, flag: flagOf(m.code) })),
      allOption: { ...ALL_MARKETS_OPTION, flag: flagOf(ALL_MARKETS) },
      setMarket,
      flag: isAll ? flagOf(ALL_MARKETS) : flagOf(current?.code || 'BR'),
      country,
      marketUnavailable: unavailable,
    };
  }, [markets, market, setMarket, country, unavailable]);

  return <MarketContext.Provider value={value}>{children}</MarketContext.Provider>;
}

export function useMarket() {
  const ctx = useContext(MarketContext);
  if (!ctx) throw new Error('useMarket precisa estar dentro de <MarketProvider>.');
  return ctx;
}