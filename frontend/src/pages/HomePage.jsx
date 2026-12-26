import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Refrigerator, Laptop, Wrench, Tv, Wind, ChefHat,
  ArrowRight, Gift, ChevronLeft, ChevronRight, Newspaper,
} from 'lucide-react';
import Head from '../components/Head';
import BrandLogo from '../components/BrandLogo';
import { useAsync } from '../lib/hooks';
import {
  fetchSegments, fetchGifts, fetchArticles, giftMedia, giftFrameLink, giftCtaLink,
  formatDate, mediaUrl,
} from '../lib/store';
import { useSiteSettings } from '../lib/siteSettings';
import { useI18n } from '../lib/i18n';
import { logoEffectFromSettings } from '../lib/logoEffect';

const segmentIcons = {
  eletrodomesticos: Refrigerator,
  informatica: Laptop,
  ferramentas: Wrench,
  eletronicos: Tv,
  climatizacao: Wind,
  cozinha: ChefHat,
};

/* Translucent panels — the layout watermark shows through behind them */
const PAINEL = 'rounded-2xl border border-[#D4AF37]/20 bg-black/25';

/* Default duration of each frame when the media does not define display_seconds */
const DURACAO_PADRAO_MS = 5000;

/* The backend returns articles in English (title, cover_url, published_at);
   the old article page uses the Portuguese names. Accepts both. */
function normalizarArtigo(a) {
  return {
    slug: a.slug || a.id,
    titulo: a.title || a.titulo || '',
    resumo: a.excerpt || a.resumo || '',
    capa: a.cover_url || a.capa || '',
    data: a.published_at || a.data || '',
  };
}

export default function HomePage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [term, setTerm] = useState('');
  const [slide, setSlide] = useState(0);
  const [midia, setMidia] = useState(0); // frame index inside the current gift
  const s = useSiteSettings();

  const { data: segmentsData, loading: loadingSegments, error: segError } = useAsync(
    () => fetchSegments(),
    []
  );
  const { data: giftsData, loading: loadingGifts } = useAsync(() => fetchGifts(), []);
  const { data: articlesData, loading: loadingArticles } = useAsync(() => fetchArticles(), []);

  const segments = segmentsData || [];

  const ativos = useMemo(
    () => [...(giftsData || [])].sort((a, b) => (a.position || 0) - (b.position || 0)),
    [giftsData]
  );

  const artigos = useMemo(
    () =>
      [...(articlesData || [])]
        .map(normalizarArtigo)
        .sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')))
        .slice(0, 8),
    [articlesData]
  );

  useEffect(() => {
    if (slide >= ativos.length) setSlide(0);
  }, [ativos.length, slide]);

  const atual = ativos[slide];

  /* Gift media already in the order set in the panel (position).
     The carousel sequence is exactly the order of the cards in the manager. */
  const midias = useMemo(() => giftMedia(atual), [atual]);
  const midiaAtual = midias[Math.min(midia, midias.length - 1)] || null;

  /* Dwell time: display_ms comes from GiftMedia.display_seconds
     (2.5 s -> 2500). Without a defined value, falls back to 5 s. */
  const duracaoMs = midiaAtual?.display_ms || DURACAO_PADRAO_MS;

  useEffect(() => {
    if (!ativos.length) return undefined;
    if (midias.length < 2 && ativos.length < 2) return undefined;

    const timer = setTimeout(() => {
      // there are still frames inside this gift: advance only the media
      if (midias.length > 1 && midia < midias.length - 1) {
        setMidia(midia + 1);
        return;
      }
      // end of the media queue: back to the first frame and change gift
      setMidia(0);
      setSlide((v) => (v + 1) % ativos.length);
    }, duracaoMs);

    return () => clearTimeout(timer);
  }, [slide, midia, midias.length, ativos.length, duracaoMs]);

  const prev = () => {
    setMidia(0);
    setSlide((v) => (v - 1 + ativos.length) % ativos.length);
  };
  const next = () => {
    setMidia(0);
    setSlide((v) => (v + 1) % ativos.length);
  };

  const irPara = (i) => {
    setMidia(0);
    setSlide(i);
  };

  const go = (e) => {
    e.preventDefault();
    navigate(`/produtos?q=${encodeURIComponent(term.trim())}`);
  };

  /* Gift fields: the backend uses English (title, subtitle, cta_label);
     the old Portuguese names stay as a fallback. */
  const giftTitulo = atual?.title || atual?.titulo || '';
  const giftCta = atual?.cta_label || atual?.botao || t('home.ctaFallback');

  /* Caption of the current frame (GiftMedia.caption) takes the place of the old
     subtitle. If the frame has no caption, falls back to the gift subtitle. */
  const giftLegenda = (
    midiaAtual?.caption ||
    atual?.subtitle ||
    atual?.subtitulo ||
    ''
  ).trim();

  /* Click target of the frame (new tab):
     frame link -> gift general link -> product page -> offer. */
  const linkFrame = giftFrameLink(atual, midiaAtual);

  /* CTA button target: general link -> offer -> frame fallback. */
  const link = giftCtaLink(atual, midiaAtual);

  /* Brand — MAIN logo (large) in the strip; the secondary one goes in the navbar */
  const nome = (s.site_name || 'Gmoney Club X').trim();
  const tagline = (s.tagline || '').trim();
  const logoPrincipal = mediaUrl(s.primary_logo || '');
  /* Transparency configured in the settings panel (chroma key / gradient). */
  const logoEffect = useMemo(() => logoEffectFromSettings(s, 'primary'), [s]);

  /* Optional header (Settings -> Header). Only shown when filled in. */
  const heroTitulo = (s.header_title || '').trim();
  const heroSubtitulo = (s.header_subtitle || '').trim();
  const heroTexto = (s.header_text || '').trim();
  const ctaLabel = (s.header_cta_label || '').trim();
  const ctaUrl = (s.header_cta_url || '').trim();
  const temHero = heroTitulo || heroSubtitulo || heroTexto || (ctaLabel && ctaUrl);
  const ctaExterno = /^https?:\/\//i.test(ctaUrl);
  const ctaCls =
    'inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#D4AF37] px-5 py-2 text-sm font-bold text-black transition hover:bg-[#e6c352] active:scale-[0.98]';

  return (
    <>
      <Head
        title={t('home.metaTitle', { name: nome })}
        description={s.meta_description || t('home.metaDescription')}
      />

      {temHero && (
        <section className="mx-auto w-full max-w-[72rem] px-5 pt-5">
          <div className={`${PAINEL} px-6 py-6 text-center`}>
            {heroTitulo && (
              <h1 className="text-xl font-black leading-tight text-white sm:text-2xl">{heroTitulo}</h1>
            )}
            {heroSubtitulo && (
              <p className="mt-1 text-sm font-semibold text-[#D4AF37]">{heroSubtitulo}</p>
            )}
            {heroTexto && (
              <p className="mx-auto mt-2 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-neutral-300">
                {heroTexto}
              </p>
            )}
            {ctaLabel && ctaUrl && (
              <div className="mt-4 flex justify-center">
                {ctaExterno ? (
                  <a href={ctaUrl} target="_blank" rel="noreferrer" className={ctaCls}>
                    {ctaLabel}
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </a>
                ) : (
                  <Link to={ctaUrl} className={ctaCls}>
                    {ctaLabel}
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </Link>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* MAIN STRIP: gifts (left) | logo (center, square) | articles (right)
          Height 10% smaller than the original (400px -> 360px on desktop).
          The center frame has width = height (360x360) and the leftover width
          is split evenly between the gifts and articles frames. */}
      <section className="mx-auto w-full max-w-[72rem] px-5 pt-4">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px_minmax(0,1fr)] lg:gap-4">
          {/* LEFT — gifts panel (carousel) */}
          <div className="order-1 h-[234px] lg:h-[360px]">
            {loadingGifts ? (
              <div className={`${PAINEL} h-full w-full animate-pulse`} />
            ) : atual ? (
              <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-[#D4AF37]/30 bg-black/40">
                <div className="relative min-h-0 flex-1">
                  {midiaAtual?.kind === 'video' ? (
                    <video
                      key={midiaAtual.id}
                      src={midiaAtual.url}
                      poster={midiaAtual.poster_url || undefined}
                      autoPlay
                      muted
                      loop
                      playsInline
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : midiaAtual?.url ? (
                    <img
                      key={midiaAtual.id}
                      src={midiaAtual.url}
                      alt={midiaAtual.alt_text || giftTitulo}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-black/60 via-black/70 to-[#D4AF37]/20">
                      <Gift className="h-16 w-16 text-[#D4AF37]/60" strokeWidth={1.25} />
                    </div>
                  )}

                  {/* CLICKABLE FRAME — frame link or gift general link, in another tab */}
                  {linkFrame && (
                    <a
                      href={linkFrame}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t('home.openInNewTab', {
                        name: giftTitulo || t('products.productFallback'),
                      })}
                      title={giftTitulo || t('home.openProduct')}
                      className="absolute inset-0 z-10 cursor-pointer"
                    />
                  )}

                  <div className="pointer-events-none absolute inset-0 z-20 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />

                  {/* Indicator of the gift frames (order = panel) */}
                  {midias.length > 1 && (
                    <div className="absolute right-3 top-3 z-30 flex gap-1">
                      {midias.map((m, i) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMidia(i)}
                          aria-label={t('home.frameOf', { n: i + 1, total: midias.length })}
                          className={`h-1.5 rounded-full transition-all ${
                            i === midia ? 'w-5 bg-[#D4AF37]' : 'w-1.5 bg-white/50 hover:bg-white/80'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
                    <div className="max-w-xl">
                      <h1 className="text-lg font-black leading-tight text-white sm:text-2xl">
                        {giftTitulo}
                      </h1>
                      {/* FRAME CAPTION — takes the place of the old subtitle */}
                      {giftLegenda && (
                        <p className="mt-1 text-sm italic text-neutral-300">{giftLegenda}</p>
                      )}
                    </div>
                    {link && (
                      <a
                        href={link}
                        target="_blank"
                        rel="noreferrer"
                        className="pointer-events-auto inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full bg-[#D4AF37] px-5 py-2 text-xs font-bold uppercase tracking-wide text-black transition hover:bg-[#e6c352] active:scale-[0.98]"
                      >
                        {giftCta}
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#D4AF37]/15 bg-black/40 px-4 py-2">
                  <button
                    onClick={prev}
                    aria-label={t('home.prev')}
                    className="rounded-full p-1.5 text-neutral-400 transition hover:text-[#D4AF37]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <div className="flex gap-1.5">
                    {ativos.map((g, i) => (
                      <button
                        key={g.id}
                        onClick={() => irPara(i)}
                        aria-label={t('home.goToSlide', { n: i + 1 })}
                        className={`h-1.5 rounded-full transition-all ${
                          i === slide ? 'w-6 bg-[#D4AF37]' : 'w-1.5 bg-neutral-700'
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    onClick={next}
                    aria-label={t('home.next')}
                    className="rounded-full p-1.5 text-neutral-400 transition hover:text-[#D4AF37]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div
                className={`${PAINEL} flex h-full w-full flex-col items-center justify-center gap-3 border-dashed text-sm text-neutral-500`}
              >
                <Gift className="h-10 w-10 text-[#D4AF37]/25" strokeWidth={1.25} />
                {t('home.noGifts')}
              </div>
            )}
          </div>

          {/* CENTER — main logo, square (360x360 on desktop).
              BrandLogo applies the transparency configured in the panel
              (chroma key and/or gradient); PNGs with alpha pass through. */}
          <div
            className={`${PAINEL} order-2 flex h-[153px] items-center justify-center overflow-hidden p-4 lg:h-[360px] lg:w-[360px] lg:p-8`}
          >
            {logoPrincipal ? (
              <BrandLogo
                src={logoPrincipal}
                alt={nome}
                effect={logoEffect}
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <div className="text-center">
                <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[#D4AF37] text-3xl font-black text-black">
                  {(nome || 'G').slice(0, 1).toUpperCase()}
                </span>
                <p className="mt-3 text-sm font-black uppercase tracking-[0.2em] text-[#D4AF37]">
                  {nome}
                </p>
                {tagline && (
                  <p className="mt-1 text-[10px] uppercase tracking-[0.3em] text-neutral-500">
                    {tagline}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* RIGHT — article list, same height as the carousel */}
          <div className={`${PAINEL} order-3 flex h-[288px] flex-col overflow-hidden lg:h-[360px]`}>
            <div className="flex shrink-0 items-center justify-between border-b border-[#D4AF37]/15 px-4 py-3">
              <h2 className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
                <Newspaper className="h-3.5 w-3.5" strokeWidth={1.9} />
                {t('nav.articles')}
              </h2>
              <Link
                to="/artigos"
                className="text-[11px] text-neutral-500 transition hover:text-[#D4AF37]"
              >
                {t('common.seeAll')} →
              </Link>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {loadingArticles ? (
                <div className="space-y-3 p-4">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-14 animate-pulse rounded-lg bg-white/5" />
                  ))}
                </div>
              ) : artigos.length === 0 ? (
                <p className="p-4 text-xs text-neutral-500">{t('articles.empty')}</p>
              ) : (
                <ul className="divide-y divide-white/5">
                  {artigos.map((a) => (
                    <li key={a.slug}>
                      <Link
                        to={`/artigos/${a.slug}`}
                        className="group flex items-center gap-3 px-4 py-3 transition hover:bg-black/40"
                      >
                        <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#D4AF37]/15 bg-black/40">
                          {a.capa ? (
                            <img
                              src={mediaUrl(a.capa)}
                              alt={a.titulo}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="grid h-full w-full place-items-center bg-gradient-to-br from-black/40 to-[#D4AF37]/15">
                              <Newspaper className="h-4 w-4 text-[#D4AF37]/60" strokeWidth={1.5} />
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 block text-[13px] font-semibold leading-snug text-neutral-200 transition group-hover:text-[#D4AF37]">
                            {a.titulo}
                          </span>
                          {a.data && (
                            <span className="mt-1 block text-[10px] uppercase tracking-wider text-neutral-600">
                              {formatDate(a.data)}
                            </span>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SEARCH (without the suggestion labels) */}
      <section className="mx-auto mt-8 max-w-2xl px-5 text-center">
        <form
          onSubmit={go}
          className="mx-auto flex max-w-xl items-center gap-2 rounded-full border border-[#D4AF37]/40 bg-black/40 px-4 py-2 focus-within:border-[#D4AF37]"
        >
          <Search className="h-5 w-5 shrink-0 text-[#D4AF37]" strokeWidth={1.75} />
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={t('home.searchPlaceholder')}
            className="min-h-[44px] w-full bg-transparent text-neutral-200 placeholder:text-neutral-600 outline-none"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-full bg-[#D4AF37] px-5 text-sm font-semibold text-black transition hover:bg-[#e6c352] active:scale-[0.98]"
          >
            {t('common.search')}
          </button>
        </form>
      </section>

      {/* SEGMENTS */}
      <section className="mx-auto max-w-[72rem] px-5 py-10 sm:py-14">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-sm uppercase tracking-[0.3em] text-neutral-500">{t('home.bySegment')}</h2>
          <p className="text-xs text-neutral-600">{t('home.chooseCategory')}</p>
        </div>

        {segError && (
          <p className="mt-4 rounded-lg border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-300">
            {t('home.segmentsError', { error: segError.message })}
          </p>
        )}
        {loadingSegments ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className={`${PAINEL} min-h-[84px] animate-pulse`} />
            ))}
          </div>
        ) : (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {segments.map((seg) => {
              const Icon = segmentIcons[seg.slug] || Search;
              return (
                <button
                  key={seg.slug}
                  onClick={() => navigate(`/produtos?segmento=${seg.slug}`)}
                  className={`${PAINEL} group flex min-h-[84px] items-center gap-4 px-5 py-4 text-left transition hover:border-[#D4AF37]/60 hover:bg-black/40 active:scale-[0.99]`}
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#D4AF37]/30 text-[#D4AF37]">
                    <Icon className="h-5 w-5" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-neutral-100">{seg.nome}</span>
                    <span className="block text-xs text-neutral-500">
                      {t('home.seeCategoryProducts')}
                    </span>
                  </span>
                  <ArrowRight
                    className="h-5 w-5 shrink-0 text-neutral-600 transition group-hover:text-[#D4AF37]"
                    strokeWidth={1.75}
                  />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}