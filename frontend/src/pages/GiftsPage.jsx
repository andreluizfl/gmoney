import React, { useMemo, useState } from 'react';
import { Gift, ArrowRight } from 'lucide-react';
import Head from '../components/Head';
import { useAsync } from '../lib/hooks';
import { useI18n } from '../lib/i18n';
import { fetchGifts, giftMedia, giftFrameLink, giftCtaLink } from '../lib/store';

/* Fotos e vídeos do presente, na ordem cadastrada no painel.
   Clicar no frame abre o destino dele em outra aba: link do frame -> link
   geral do presente -> página do produto -> oferta. Vídeo tem controles,
   então ali o atalho fica no botão "Ver produto ↗". */
function Galeria({ midias, titulo, gift, indice, onIndice }) {
  const { t } = useI18n();

  if (!midias.length) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-900 to-[#D4AF37]/15">
        <Gift className="h-10 w-10 text-[#D4AF37]/60" strokeWidth={1.25} />
      </div>
    );
  }

  const total = midias.length;
  const atual = midias[Math.min(indice, total - 1)];
  const href = giftFrameLink(gift, atual);
  const ehVideo = atual.kind === 'video';

  return (
    <div className="relative h-full w-full">
      {ehVideo ? (
        <video
          key={atual.id}
          src={atual.url}
          poster={atual.poster_url || undefined}
          className="h-full w-full object-cover"
          controls
          playsInline
          preload="metadata"
        />
      ) : href ? (
        <a
          key={atual.id}
          href={href}
          target="_blank"
          rel="noreferrer"
          title={titulo || t('gifts.openProduct')}
          aria-label={t('gifts.openInNewTab', { name: titulo || t('products.productFallback') })}
          className="block h-full w-full cursor-pointer"
        >
          <img
            src={atual.url}
            alt={atual.alt_text || titulo}
            className="h-full w-full object-cover"
          />
        </a>
      ) : (
        <img
          key={atual.id}
          src={atual.url}
          alt={atual.alt_text || titulo}
          className="h-full w-full object-cover"
        />
      )}

      {ehVideo && href && (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="absolute right-2 top-2 z-20 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] transition hover:bg-black/90"
        >
          {t('gifts.seeProduct')}
        </a>
      )}

      {total > 1 && (
        <>
          <button
            type="button"
            onClick={() => onIndice((n) => (n - 1 + total) % total)}
            aria-label={t('gifts.prevMedia')}
            className="absolute left-2 top-1/2 z-20 -translate-y-1/2 rounded-full bg-black/60 px-2 py-1 text-xs text-white transition hover:bg-black/80"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => onIndice((n) => (n + 1) % total)}
            aria-label={t('gifts.nextMedia')}
            className="absolute right-2 top-1/2 z-20 -translate-y-1/2 rounded-full bg-black/60 px-2 py-1 text-xs text-white transition hover:bg-black/80"
          >
            ›
          </button>
          <div className="absolute bottom-2 left-1/2 z-20 flex -translate-x-1/2 gap-1">
            {midias.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onIndice(idx)}
                aria-label={t('gifts.media', { n: idx + 1 })}
                className={`h-1.5 w-4 rounded-full transition ${idx === indice ? 'bg-[#D4AF37]' : 'bg-white/40'}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* Cartão do presente: guarda o frame atual para a legenda acompanhar a troca. */
function GiftCard({ gift, numero }) {
  const { t } = useI18n();
  const midias = useMemo(() => giftMedia(gift), [gift]);
  const [indice, setIndice] = useState(0);

  const atual = midias[Math.min(indice, midias.length - 1)] || null;
  const titulo = gift.title || gift.titulo || '';
  /* Legenda do frame atual (GiftMedia.caption); sem legenda, cai no subtítulo. */
  const legenda = (atual?.caption || gift.subtitle || gift.subtitulo || '').trim();
  const link = giftCtaLink(gift, midias[0]);

  return (
    <article className="overflow-hidden rounded-2xl border border-neutral-900 bg-neutral-950/70 transition hover:border-[#D4AF37]/40 sm:flex">
      <div className="relative aspect-[16/9] w-full shrink-0 sm:aspect-[4/3] sm:w-72">
        <Galeria
          midias={midias}
          titulo={titulo}
          gift={gift}
          indice={indice}
          onIndice={setIndice}
        />
        <span className="absolute left-2 top-2 z-20 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-[#D4AF37]">
          #{numero}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-4 p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-bold leading-snug text-neutral-100">{titulo}</h2>
          {/* LEGENDA DO FRAME — ocupa o lugar do antigo subtítulo */}
          {legenda && <p className="mt-1 text-sm italic text-neutral-400">{legenda}</p>}
        </div>
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[40px] w-fit items-center gap-2 rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/5 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-black"
          >
            {gift.cta_label || gift.botao || t('gifts.ctaFallback')}
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
          </a>
        )}
      </div>
    </article>
  );
}

export default function GiftsPage() {
  const { t } = useI18n();
  const { data, loading, error, reload } = useAsync(() => fetchGifts(), []);

  // A API já devolve só os presentes ativos e dentro da janela de campanha.
  const ativos = data || [];

  return (
    <>
      <Head title={t('gifts.metaTitle')} />

      <section className="mx-auto max-w-[64rem] px-5 pt-10">
        <p className="text-xs uppercase tracking-[0.35em] text-neutral-500">{t('gifts.kicker')}</p>
        <h1 className="mt-2 text-3xl font-black text-[#D4AF37] sm:text-4xl">{t('nav.gifts')}</h1>
        <p className="mt-2 text-sm text-neutral-500">{t('gifts.subtitle')}</p>
      </section>

      <section className="mx-auto max-w-[64rem] space-y-6 px-5 py-10">
        {loading && (
          <div className="space-y-6">
            {[0, 1].map((i) => (
              <div key={i} className="h-56 animate-pulse rounded-2xl border border-neutral-900 bg-neutral-900/60" />
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-900 bg-red-950/40 p-6 text-center">
            <p className="text-sm text-red-300">
              {t('gifts.loadError', { error: error.message })}
            </p>
            <button onClick={reload} className="mt-3 text-xs text-[#D4AF37] underline underline-offset-4">
              {t('common.tryAgain')}
            </button>
          </div>
        )}

        {!loading && !error && ativos.length === 0 && (
          <div className="rounded-xl border border-neutral-900 bg-neutral-950/70 p-10 text-center text-neutral-500">
            {t('gifts.empty')}
          </div>
        )}

        {!loading &&
          !error &&
          ativos.map((g, i) => <GiftCard key={g.id} gift={g} numero={i + 1} />)}
      </section>
    </>
  );
}