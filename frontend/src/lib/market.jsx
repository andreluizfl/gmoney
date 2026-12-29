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

/* Lista vazia de propósito: não existe país padrão no código. Quem manda é o
   que o gestor cadastrou na seção Mercados (Region), lido em /api/catalog/.
   O export permanece porque lib/store.js o importa — se algum consumidor
   antigo cair aqui, recebe lista vazia em vez de quebrar o bundle. */
export const FALLBACK_MARKETS = [];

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

/*
 * Resolve a região UMA vez e fixa o resultado no storage. A lista de códigos
 * vem do que o painel cadastrou (Region) — não existe país padrão no código.
 * Sem nenhum mercado cadastrado, o valor fica vazio e nenhum header é enviado.
 */
function resolveMarket(codes = []) {
  if (!codes.length) return { market: '', unavailable: false, country: null };

  const { code: saved, notice } = readSaved();

  if (saved) {
    if (saved === ALL_MARKETS) return { market: saved, unavailable: notice, country: null };
    if (codes.includes(saved)) return { market: saved, unavailable: false, country: null };
  }

  const country = detectCountryCode();
  if (country && codes.includes(country)) {
    persist(country, false);
    return { market: country, unavailable: false, country };
  }
  if (country) {
    persist(ALL_MARKETS, true);
    return { market: ALL_MARKETS, unavailable: true, country };
  }

  const first = codes[0];
  persist(first, false);
  return { market: first, unavailable: false, country: null };
}

const MarketContext = createContext(null);

export function MarketProvider({ children }) {
  const [markets, setMarkets] = useState([]);
  const [market, setMarketState] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [country, setCountry] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    request('/catalog/', { auth: false })
      .then((data) => {
        if (!alive) return;
        const regions = (data?.regions || []).map((region) => ({
          code: region.code,
          name: region.name,
          currency: region.currency || '',
        }));
        setMarkets(regions);
        const resolved = resolveMarket(regions.map((region) => region.code));
        setMarketState(resolved.market);
        setUnavailable(resolved.unavailable);
        setCountry(resolved.country);
      })
      .catch(() => {
        if (!alive) return;
        setMarkets([]);
        setMarketState('');
      })
      .finally(() => {
        if (alive) setReady(true);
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
    const current = isAll
      ? null
      : markets.find((item) => item.code === market) || markets[0] || null;
    return {
      market: isAll ? ALL_MARKETS : current?.code || '',
      isAll,
      ready,
      currency: current?.currency || '',
      markets: markets.map((item) => ({ ...item, flag: flagOf(item.code) })),
      allOption: { ...ALL_MARKETS_OPTION, flag: flagOf(ALL_MARKETS) },
      setMarket,
      flag: isAll ? flagOf(ALL_MARKETS) : flagOf(current?.code || ''),
      country,
      marketUnavailable: unavailable,
    };
  }, [markets, market, setMarket, country, unavailable, ready]);

  return <MarketContext.Provider value={value}>{children}</MarketContext.Provider>;
}

export function useMarket() {
  const ctx = useContext(MarketContext);
  if (!ctx) throw new Error('useMarket precisa estar dentro de <MarketProvider>.');
  return ctx;
}