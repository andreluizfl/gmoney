import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Refrigerator, Laptop, Wrench, Tv, Wind, ChefHat,
  ArrowRight, Gift, ChevronLeft, ChevronRight,
} from 'lucide-react';
import Head from '../components/Head';
import { useAsync } from '../lib/hooks';
import { fetchSegments, fetchGifts, giftImage } from '../lib/store';
import { useSiteSettings } from '../lib/siteSettings';

const segmentIcons = {
  eletrodomesticos: Refrigerator,
  informatica: Laptop,
  ferramentas: Wrench,
  eletronicos: Tv,
  climatizacao: Wind,
  cozinha: ChefHat,
};

export default function HomePage() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const [slide, setSlide] = useState(0);
  const s = useSiteSettings();

  const { data: segmentsData, loading: loadingSegments, error: segError } = useAsync(
    () => fetchSegments(),
    []
  );
  const { data: giftsData, loading: loadingGifts } = useAsync(() => fetchGifts(), []);

  const segments = segmentsData || [];
  const ativos = useMemo(
    () =>
      [...(giftsData || [])].sort((a, b) => (a.position || 0) - (b.position || 0)),
    [giftsData]
  );

  useEffect(() => {
    if (ativos.length < 2) return undefined;
    const timer = setInterval(() => setSlide((v) => (v + 1) % ativos.length), 5000);
    return () => clearInterval(timer);
  }, [ativos.length]);

  useEffect(() => {
    if (slide >= ativos.length) setSlide(0);
  }, [ativos.length, slide]);

  const atual = ativos[slide];
  const prev = () => setSlide((v) => (v - 1 + ativos.length) % ativos.length);
  const next = () => setSlide((v) => (v + 1) % ativos.length);

  const go = (e) => {
    e.preventDefault();
    navigate(`/produtos?q=${encodeURIComponent(term.trim())}`);
  };

  const img = giftImage(atual);
  const link = atual?.link || '';

  /* Cabeçalho configurável em Configurações → Cabeçalho */
  const heroTitulo = (s.header_title || '').trim();
  const heroSubtitulo = (s.header_subtitle || '').trim();
  const heroTexto = (s.header_text || '').trim();
  const ctaLabel = (s.header_cta_label || '').trim();
  const ctaUrl = (s.header_cta_url || '').trim();
  const temHero = heroTitulo || heroSubtitulo || heroTexto || (ctaLabel && ctaUrl);
  const ctaExterno = /^https?:\/\//i.test(ctaUrl);
  const ctaCls =
    'inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#D4AF37] px-6 py-2.5 text-sm font-bold text-black transition hover:bg-[#e6c352] active:scale-[0.98]';

  const nomeSite = (s.site_name || 'Gmoney Consultoria').trim();

  return (
    <>
      <Head
        title={`${nomeSite} | Especificações técnicas de produtos`}
        description={
          s.meta_description ||
          'Compare especificações técnicas de eletrodomésticos, informática, ferramentas e eletrônicos antes de comprar.'
        }
      />

      {temHero && (
        <section className="mx-auto w-full max-w-5xl px-5 pt-6">
          <div className="rounded-2xl border border-[#D4AF37]/25 bg-neutral-900/60 px-6 py-9 text-center sm:px-10">
            {heroTitulo && (
              <h1 className="text-2xl font-black leading-tight text-white sm:text-3xl">
                {heroTitulo}
              </h1>
            )}
            {heroSubtitulo && (
              <p className="mt-2 text-sm font-semibold text-[#D4AF37] sm:text-base">
                {heroSubtitulo}
              </p>
            )}
            {heroTexto && (
              <p className="mx-auto mt-3 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-neutral-300">
                {heroTexto}
              </p>
            )}
            {ctaLabel && ctaUrl && (
              <div className="mt-5 flex justify-center">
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

      <section className="mx-auto w-full max-w-5xl px-5">
        {loadingGifts ? (
          <div className="aspect-[16/7] w-full animate-pulse rounded-b-2xl border border-t-0 border-neutral-800 bg-neutral-900" />
        ) : atual ? (
          <div className="overflow-hidden rounded-b-2xl border border-t-0 border-[#D4AF37]/30 bg-neutral-900">
            <div className="relative aspect-[16/7] w-full">
              {img ? (
                <img key={atual.id} src={img} alt={atual.titulo} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-900 via-neutral-950 to-[#D4AF37]/20">
                  <Gift className="h-16 w-16 text-[#D4AF37]/60" strokeWidth={1.25} />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-7">
                <div className="max-w-xl">
                  <h1 className="text-lg font-black leading-tight text-white sm:text-2xl">{atual.titulo}</h1>
                  {atual.subtitulo && <p className="mt-1 text-sm text-neutral-300">{atual.subtitulo}</p>}
                </div>
                {link && (
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full bg-[#D4AF37] px-5 py-2 text-xs font-bold uppercase tracking-wide text-black transition hover:bg-[#e6c352] active:scale-[0.98]"
                  >
                    {atual.botao || 'Ver opções'}
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                  </a>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-neutral-800 bg-neutral-950/80 px-4 py-2">
              <button onClick={prev} aria-label="Anterior" className="rounded-full p-1.5 text-neutral-400 transition hover:text-[#D4AF37]">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex gap-1.5">
                {ativos.map((g, i) => (
                  <button
                    key={g.id}
                    onClick={() => setSlide(i)}
                    aria-label={`Ir para o slide ${i + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      i === slide ? 'w-6 bg-[#D4AF37]' : 'w-1.5 bg-neutral-700'
                    }`}
                  />
                ))}
              </div>
              <button onClick={next} aria-label="Próximo" className="rounded-full p-1.5 text-neutral-400 transition hover:text-[#D4AF37]">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex aspect-[16/7] w-full items-center justify-center rounded-b-2xl border border-t-0 border-neutral-800 bg-neutral-900 text-sm text-neutral-600">
            Nenhum presente cadastrado.
          </div>
        )}
      </section>

      <section className="mx-auto mt-8 max-w-2xl px-5 text-center">
        <form
          onSubmit={go}
          className="mx-auto flex max-w-xl items-center gap-2 rounded-full border border-[#D4AF37]/40 bg-neutral-950/80 px-4 py-2 focus-within:border-[#D4AF37]"
        >
          <Search className="h-5 w-5 shrink-0 text-[#D4AF37]" strokeWidth={1.75} />
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Buscar: geladeira, fogão, ventilador, lavadora..."
            className="min-h-[44px] w-full bg-transparent text-neutral-200 placeholder:text-neutral-600 outline-none"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-full bg-[#D4AF37] px-5 text-sm font-semibold text-black transition hover:bg-[#e6c352] active:scale-[0.98]"
          >
            Buscar
          </button>
        </form>

        <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs text-neutral-500">
          {['geladeira', 'fogão', 'ventilador', 'lavadora', 'notebook'].map((t) => (
            <button
              key={t}
              onClick={() => navigate(`/produtos?q=${encodeURIComponent(t)}`)}
              className="rounded-full border border-neutral-800 px-3 py-1 transition hover:border-[#D4AF37]/50 hover:text-[#D4AF37]"
            >
              {t}
            </button>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-[72rem] px-5 py-10 sm:py-14">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-sm uppercase tracking-[0.3em] text-neutral-500">Buscar por segmento</h2>
          <p className="text-xs text-neutral-600">Escolha uma categoria para ver os produtos</p>
        </div>

        {segError && (
          <p className="mt-4 rounded-lg border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-300">
            Não foi possível carregar os segmentos: {segError.message}
          </p>
        )}
        {loadingSegments ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="min-h-[84px] animate-pulse rounded-xl border border-neutral-900 bg-neutral-900/60" />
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
                  className="group flex min-h-[84px] items-center gap-4 rounded-xl border border-neutral-900 bg-neutral-950/70 px-5 py-4 text-left transition hover:border-[#D4AF37]/60 hover:bg-neutral-900/60 active:scale-[0.99]"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#D4AF37]/30 text-[#D4AF37]">
                    <Icon className="h-5 w-5" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-neutral-100">{seg.nome}</span>
                    <span className="block text-xs text-neutral-500">Ver produtos desta categoria</span>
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