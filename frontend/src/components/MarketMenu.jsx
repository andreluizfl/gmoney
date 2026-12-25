import React, { useEffect, useRef, useState } from 'react';
import { Check, MapPin } from 'lucide-react';
import { ALL_MARKETS, useMarket } from '../lib/market';
import { useI18n } from '../lib/i18n';

export default function MarketMenu() {
  const { market, markets, allOption, isAll, setMarket, flag } = useMarket();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  /* "Todos os países" vem primeiro; depois os mercados cadastrados. */
  const opcoes = [allOption, ...markets].filter(Boolean);
  const atual = opcoes.find((o) => o.code === market) || allOption;

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('nav.market')}
        title={t('nav.market')}
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-neutral-800 bg-neutral-950/70 px-2.5 py-1.5 text-sm text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
      >
        <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
        <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-neutral-500 md:inline">
          {t('market.country')}
        </span>
        <span aria-hidden className="text-base leading-none">
          {flag}
        </span>
        <span className="hidden text-xs font-semibold sm:inline">
          {isAll ? t('market.allShort') : atual?.name || market}
        </span>
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={t('nav.market')}
          className="absolute right-0 z-[60] mt-2 w-56 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900 p-1 shadow-xl"
        >
          <li className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
            {t('market.country')}
          </li>
          {opcoes.map((item) => {
            const active = item.code === market;
            const label = item.code === ALL_MARKETS ? t('market.all') : item.name;
            return (
              <li key={item.code}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    setMarket(item.code);
                    setOpen(false);
                    // recarrega as listas que dependem do mercado
                    window.dispatchEvent(new CustomEvent('gmoney:market-changed'));
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${
                    active
                      ? 'bg-[#D4AF37]/10 text-[#D4AF37]'
                      : 'text-neutral-300 hover:bg-neutral-800'
                  }`}
                >
                  <span aria-hidden className="text-base leading-none">
                    {item.flag}
                  </span>
                  <span className="flex-1">{label}</span>
                  {item.currency && (
                    <span className="text-[10px] text-neutral-500">{item.currency}</span>
                  )}
                  {active && <Check className="h-3.5 w-3.5" strokeWidth={2.2} />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}