import React from 'react';
import { ALL_MARKETS, useMarket } from '../lib/market';
import { useI18n } from '../lib/i18n';

/* Filtro de localidade. Usa o mercado global (o mesmo do menu do topo):
   trocar aqui atualiza o cabeçalho X-Market enviado pela API e dispara
   a recarga das listagens. */
export default function MarketFilter({ className = '' }) {
  const { market, markets, allOption, setMarket } = useMarket();
  const { t } = useI18n();

  if (!markets?.length) return null;

  const chip = (ativo) =>
    `rounded-full border px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
      ativo
        ? 'border-[#D4AF37] bg-[#D4AF37] text-black'
        : 'border-neutral-800 text-neutral-400 hover:border-[#D4AF37]/50 hover:text-[#D4AF37]'
    }`;

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <span className="text-xs uppercase tracking-wider text-neutral-500">{t('market.country')}</span>

      <button
        type="button"
        onClick={() => setMarket(ALL_MARKETS)}
        aria-pressed={market === ALL_MARKETS}
        className={chip(market === ALL_MARKETS)}
      >
        <span className="mr-1">{allOption?.flag || '🌐'}</span>
        {t('market.all')}
      </button>

      {markets.map((m) => (
        <button
          key={m.code}
          type="button"
          onClick={() => setMarket(m.code)}
          aria-pressed={market === m.code}
          className={chip(market === m.code)}
        >
          <span className="mr-1">{m.flag}</span>
          {m.name}
        </button>
      ))}
    </div>
  );
}