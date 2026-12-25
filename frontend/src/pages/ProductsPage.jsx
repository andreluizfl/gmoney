import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Search, Package, X, Scale, ArrowLeft, ArrowRight, ExternalLink,
} from 'lucide-react';
import Head from '../components/Head';
import { useAsync } from '../lib/hooks';
import { useMarket } from '../lib/market';
import { request, mediaUrl } from '../lib/api';
import {
  fetchPublicProducts, fetchCategories, fetchSegments, productImage, trackProductView,
} from '../lib/store';

/* Maximum number of products in a comparison. */
const MAX_COMPARE = 4;

const PAGE_SIZE_DEFAULT = 12;
const PAGE_SIZES = [12, 24, 48];
const VIEW_MODES = [
  { id: 'pagination', label: 'Paginação' },
  { id: 'scroll', label: 'Rolagem automática' },
];
const MODE_STORAGE_KEY = 'gmoney.produtos.modo';

/* ========================================================================== */
/*  LISTING                                                                   */
/* ========================================================================== */

export default function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const segmento = params.get('segmento') || '';
  const categoria = params.get('categoria') || '';
  /* The country comes from the top selector (MarketProvider) and travels in
     the X-Market header. It is listed in the dependencies below only so the
     list reloads when it changes. */
  const { market } = useMarket();

  const [term, setTerm] = useState(q);
  const [selected, setSelected] = useState([]);
  const [message, setMessage] = useState('');
  const [comparing, setComparing] = useState(false);
  const compareRef = useRef(null);

  const { data: catsData } = useAsync(() => fetchCategories(), []);
  const { data: segData } = useAsync(() => fetchSegments(), []);
  const {
    data: productsData,
    loading,
    error,
    reload,
  } = useAsync(
    () => fetchPublicProducts({ q, segmento, categoria, market }),
    [q, segmento, categoria, market]
  );

  const categories = catsData || [];
  const segments = segData || [];
  const items = productsData || [];

  /* ------------------ view mode: pagination / infinite scroll ------------------ */

  const [mode, setMode] = useState(() => {
    try {
      return localStorage.getItem(MODE_STORAGE_KEY) || 'pagination';
    } catch {
      return 'pagination';
    }
  });
  const [pageSize, setPageSize] = useState(PAGE_SIZE_DEFAULT);
  const [page, setPage] = useState(1);
  const [scrollCount, setScrollCount] = useState(PAGE_SIZE_DEFAULT);
  const sentinelRef = useRef(null);
  const listRef = useRef(null);
  const firstScroll = useRef(true);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      /* browser without storage */
    }
  }, [mode]);

  /* Search, filters, country or page size changed: back to the first page. */
  useEffect(() => {
    setPage(1);
    setScrollCount(pageSize);
  }, [q, segmento, categoria, market, pageSize, items.length]);

  const totalProducts = items.length;
  const totalPages = Math.max(1, Math.ceil(totalProducts / pageSize));
  const currentPage = Math.min(Math.max(page, 1), totalPages);
  const pageStart = (currentPage - 1) * pageSize;

  const displayed =
    mode === 'pagination'
      ? items.slice(pageStart, pageStart + pageSize)
      : items.slice(0, Math.min(scrollCount, totalProducts));

  /* When the page changes, go back to the top of the list. */
  useEffect(() => {
    if (firstScroll.current) {
      firstScroll.current = false;
      return;
    }
    if (mode === 'pagination') {
      listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [currentPage, mode]);

  /* Infinite scroll: loads the next batch when the sentinel becomes visible. */
  useEffect(() => {
    if (mode !== 'scroll') return undefined;
    if (scrollCount >= totalProducts) return undefined;
    const target = sentinelRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setScrollCount((count) => Math.min(totalProducts, count + pageSize));
        }
      },
      { rootMargin: '240px 0px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [mode, scrollCount, totalProducts, pageSize]);

  const leafCategories = useMemo(
    () =>
      categories.filter((category) => {
        if (category.parent === null || category.parent === undefined) return false; // leaves only
        return !segmento || category.parent === segmento;
      }),
    [categories, segmento]
  );

  function applyParams(next) {
    const nextParams = {};
    if (next.q) nextParams.q = next.q;
    if (next.categoria) nextParams.categoria = next.categoria;
    if (next.segmento) nextParams.segmento = next.segmento;
    setParams(nextParams);
  }

  function chooseCategory(slug) {
    setSelected([]);
    setComparing(false);
    setMessage('');
    applyParams({ q, segmento, categoria: slug });
  }

  function toggle(product) {
    setMessage('');
    const exists = selected.some((entry) => entry.id === product.id);
    if (exists) {
      setSelected(selected.filter((entry) => entry.id !== product.id));
      setComparing(false);
      return;
    }
    if (selected.length > 0 && selected[0].categoria !== product.categoria) {
      setMessage('Só é possível comparar produtos da mesma categoria. Limpe a seleção para trocar de categoria.');
      return;
    }
    if (selected.length >= MAX_COMPARE) {
      setMessage(`Você pode comparar no máximo ${MAX_COMPARE} produtos.`);
      return;
    }
    setSelected([...selected, product]);
    setComparing(false);
  }

  function startCompare() {
    if (selected.length < 2) {
      setMessage('Selecione pelo menos 2 produtos da mesma categoria para comparar.');
      return;
    }
    setMessage('');
    setComparing(true);
    setTimeout(() => compareRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  const segmentName = segments.find((s) => s.slug === segmento)?.nome;
  const categoryName = categories.find((c) => c.slug === categoria)?.nome;

  const specNames = [...new Set(selected.flatMap((product) => (product.specs || []).map((s) => s.nome)))];
  const rows = [
    { label: 'Marca', get: (product) => product.marca || '—' },
    { label: 'Preço', get: (product) => product.preco || '—' },
    { label: 'Resumo', get: (product) => product.resumo || '—' },
    ...specNames.map((name) => ({
      label: name,
      get: (product) => (product.specs || []).find((s) => s.nome === name)?.valor || '—',
    })),
    { label: 'Considerações', get: (product) => product.consideracoes || '—' },
    { label: 'Onde comprar', get: (product) => (product.links || []).map((l) => l.loja).join(', ') || '—' },
  ];

  return (
    <>
      <Head
        title="Produtos | Gmoney Consultoria"
        description="Liste produtos por categoria, filtre pelo nome e compare até 4 produtos da mesma categoria."
      />

      <section className="mx-auto max-w-[72rem] px-5 pt-10">
        <Link
          to="/"
          className="mb-6 inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#D4AF37]/50 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-black active:scale-[0.98]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Voltar
        </Link>

        <p className="text-xs uppercase tracking-[0.35em] text-neutral-500">Catálogo</p>

        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h1 className="text-3xl font-black text-[#D4AF37] sm:text-4xl">
            {q ? `Busca: ${q}` : categoryName || segmentName || 'Todos os produtos'}
          </h1>
          <p className="text-sm text-neutral-500">
            {loading ? 'Carregando...' : `${items.length} produto(s) encontrado(s)`}
          </p>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            applyParams({ q: term.trim(), segmento, categoria });
          }}
          className="mt-5 flex max-w-lg items-center gap-2 rounded-full border border-[#D4AF37]/40 bg-neutral-950/80 px-4 py-2"
        >
          <Search className="h-5 w-5 shrink-0 text-[#D4AF37]" strokeWidth={1.75} />
          <input
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Filtrar pelo nome do produto"
            className="min-h-[44px] w-full bg-transparent text-neutral-200 placeholder:text-neutral-600 outline-none"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-full bg-[#D4AF37] px-5 text-sm font-semibold text-black transition hover:bg-[#e6c352]"
          >
            Filtrar
          </button>
        </form>
      </section>

      <section className="mx-auto max-w-[72rem] px-5 py-8">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => chooseCategory('')}
            className={`rounded-full border px-4 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
              !categoria
                ? 'border-[#D4AF37] bg-[#D4AF37] text-black'
                : 'border-neutral-800 text-neutral-400 hover:border-[#D4AF37]/50 hover:text-[#D4AF37]'
            }`}
          >
            Todas as categorias
          </button>
          {leafCategories.map((category) => (
            <button
              key={category.slug}
              onClick={() => chooseCategory(category.slug)}
              className={`rounded-full border px-4 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
                categoria === category.slug
                  ? 'border-[#D4AF37] bg-[#D4AF37] text-black'
                  : 'border-neutral-800 text-neutral-400 hover:border-[#D4AF37]/50 hover:text-[#D4AF37]'
              }`}
            >
              {category.nome}
            </button>
          ))}
        </div>

        {/* VIEW OPTIONS: pagination or infinite scroll */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-900 bg-neutral-950/60 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-neutral-500">
              Visualização
            </span>
            {VIEW_MODES.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setMode(option.id)}
                aria-pressed={mode === option.id}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  mode === option.id
                    ? 'border-[#D4AF37] bg-[#D4AF37] text-black'
                    : 'border-neutral-800 text-neutral-400 hover:border-[#D4AF37]/50 hover:text-[#D4AF37]'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs text-neutral-400">
            Itens por página
            <select
              value={pageSize}
              onChange={(event) => setPageSize(Number(event.target.value) || PAGE_SIZE_DEFAULT)}
              className="rounded-lg border border-neutral-800 bg-neutral-900 px-2 py-1 text-xs text-neutral-200 focus:border-[#D4AF37] focus:outline-none"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        </div>

        {selected.length > 0 && (
          <div className="sticky bottom-4 z-30 mt-5 flex flex-col gap-3 rounded-xl border border-[#D4AF37]/40 bg-neutral-900/95 p-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-neutral-300">
              {selected.length} de {MAX_COMPARE} produto(s) selecionado(s) para comparação
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setSelected([]);
                  setComparing(false);
                  setMessage('');
                }}
                className="rounded-lg border border-neutral-700 px-4 py-2 text-sm text-neutral-300 transition hover:bg-neutral-800"
              >
                Limpar
              </button>
              <button
                onClick={startCompare}
                disabled={selected.length < 2}
                className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-black transition hover:bg-[#e6c352] disabled:opacity-50"
              >
                <Scale className="h-4 w-4" strokeWidth={2} />
                Comparar
              </button>
            </div>
          </div>
        )}

        {message && <p className="mt-3 text-xs text-yellow-400">{message}</p>}

        {comparing && selected.length >= 2 && (
          <div ref={compareRef} className="mt-8 scroll-mt-24">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-white">Comparando {selected.length} produtos</h2>
              <button onClick={() => setComparing(false)} className="text-xs text-neutral-400 hover:text-white">
                Fechar comparação ✕
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-neutral-800">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-neutral-900/70">
                    <th className="sticky left-0 z-10 w-44 bg-neutral-900 p-3 text-xs uppercase tracking-wider text-neutral-500">
                      Especificação
                    </th>
                    {selected.map((product) => (
                      <th key={product.id} className="min-w-[200px] border-l border-neutral-800 p-4 align-top">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={`/produto/${product.id}`}
                            className="text-neutral-100 transition hover:text-[#D4AF37]"
                          >
                            {product.nome}
                          </Link>
                          <button
                            onClick={() => toggle(product)}
                            title="Remover da comparação"
                            className="text-neutral-500 hover:text-[#D4AF37]"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-neutral-500">{product.marca}</p>
                        <p className="mt-2 text-base font-bold text-[#D4AF37]">{product.preco}</p>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const values = selected.map((product) => row.get(product));
                    const differs = values.some((value) => value !== values[0]);
                    const zebra = index % 2 === 1;
                    return (
                      <tr key={row.label} className={zebra ? 'bg-neutral-950' : 'bg-neutral-900/30'}>
                        <th
                          className={`sticky left-0 z-10 border-t border-neutral-800 p-3 align-top text-xs font-semibold uppercase tracking-wide text-neutral-400 ${
                            zebra ? 'bg-neutral-950' : 'bg-neutral-900'
                          }`}
                        >
                          {row.label}
                        </th>
                        {values.map((value, i) => (
                          <td
                            key={i}
                            className={`border-l border-t border-neutral-800 p-3 align-top leading-relaxed ${
                              differs ? 'bg-[#D4AF37]/5 text-neutral-100' : 'text-neutral-400'
                            }`}
                          >
                            {value}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-neutral-600">
              Linhas com valores diferentes entre os produtos ficam destacadas.
            </p>
          </div>
        )}

        {error && (
          <div className="mt-8 rounded-xl border border-red-900 bg-red-950/40 p-6 text-center">
            <p className="text-sm text-red-300">Não foi possível carregar os produtos: {error.message}</p>
            <button onClick={reload} className="mt-3 text-xs text-[#D4AF37] underline underline-offset-4">
              Tentar novamente
            </button>
          </div>
        )}

        {loading && (
          <div className="mt-6 divide-y divide-neutral-900 border-y border-neutral-900">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex items-center gap-4 py-3">
                <div className="h-20 w-24 shrink-0 animate-pulse rounded-lg bg-neutral-900" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-neutral-900" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-neutral-900/70" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="mt-8 rounded-xl border border-neutral-900 bg-neutral-950/70 p-10 text-center">
            <p className="text-neutral-400">Nenhum produto encontrado para essa busca.</p>
            <Link to="/" className="mt-4 inline-block text-sm text-[#D4AF37] underline underline-offset-4">
              Voltar à busca
            </Link>
          </div>
        )}

        {!loading && !error && items.length > 0 && (
          <>
            <div
              ref={listRef}
              className="mt-6 scroll-mt-24 divide-y divide-neutral-900 border-y border-neutral-900"
            >
              {displayed.map((product) => {
                /* Selection lives in the page state, not in the visible list:
                   the checkbox stays checked when changing pages or scrolling. */
                const isSelected = selected.some((entry) => entry.id === product.id);
                const thumbnail = productImage(product);
                return (
                  <div
                    key={product.id}
                    className={`group flex items-center gap-4 py-3 transition ${isSelected ? 'bg-[#D4AF37]/5' : ''}`}
                  >
                    {/* COMPARISON CHECKBOX — only it toggles the selection */}
                    <label
                      className="flex shrink-0 cursor-pointer items-center justify-center p-1"
                      title={isSelected ? 'Remover da comparação' : 'Selecionar para comparação'}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggle(product)}
                        aria-label={`Selecionar ${product.nome} para comparação`}
                        className="h-4 w-4 accent-[#D4AF37]"
                      />
                    </label>

                    {/* CLICKABLE ROW — opens the product data sheet */}
                    <Link to={`/produto/${product.id}`} className="flex min-w-0 flex-1 items-center gap-4">
                      <div className="flex h-20 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-900 bg-neutral-950 transition group-hover:border-[#D4AF37]/40">
                        {thumbnail ? (
                          <img src={thumbnail} alt={product.nome} className="h-full w-full object-contain" />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 text-neutral-700">
                            <Package className="h-6 w-6" strokeWidth={1.25} />
                            {product.categoria || 'Produto'}
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-base font-semibold leading-snug text-neutral-100 transition group-hover:text-[#D4AF37]">
                          {product.nome}
                        </p>
                        {product.resumo && (
                          <p className="mt-1 line-clamp-1 text-sm text-neutral-500">{product.resumo}</p>
                        )}
                        <p className="mt-1 text-xs text-neutral-600">
                          {product.marca} · {product.categoria}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="text-sm font-bold text-[#D4AF37]">{product.preco}</p>
                      </div>
                    </Link>

                    <Link
                      to={`/produto/${product.id}`}
                      className="hidden shrink-0 items-center gap-2 rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/5 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-black active:scale-[0.98] sm:inline-flex"
                    >
                      Ver ficha técnica
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                    </Link>
                  </div>
                );
              })}
            </div>

            {/* PAGINATION */}
            {mode === 'pagination' && totalPages > 1 && (
              <nav
                className="mt-5 flex flex-wrap items-center justify-center gap-3"
                aria-label="Paginação dos produtos"
              >
                <button
                  type="button"
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage <= 1}
                  className="rounded-lg border border-neutral-800 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37] disabled:opacity-40"
                >
                  ← Anterior
                </button>
                <span className="text-xs text-neutral-400">
                  Página {currentPage} de {totalPages} · {totalProducts} produto(s)
                </span>
                <button
                  type="button"
                  onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                  disabled={currentPage >= totalPages}
                  className="rounded-lg border border-neutral-800 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37] disabled:opacity-40"
                >
                  Próxima →
                </button>
              </nav>
            )}

            {/* INFINITE SCROLL — sentinel + fallback button */}
            {mode === 'scroll' && (
              <div ref={sentinelRef} className="mt-4 flex flex-col items-center gap-2 py-4">
                {scrollCount < totalProducts ? (
                  <>
                    <span className="text-xs text-neutral-500">
                      Mostrando {displayed.length} de {totalProducts} produtos...
                    </span>
                    <button
                      type="button"
                      onClick={() => setScrollCount((count) => Math.min(totalProducts, count + pageSize))}
                      className="rounded-lg border border-neutral-800 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
                    >
                      Carregar mais
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-neutral-600">
                    Fim da lista — {totalProducts} produto(s).
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}

/* ========================================================================== */
/*  PRODUCT DETAIL  (/produto/:id)                                            */
/* ========================================================================== */

/*
 * Gallery in display order: the single `media` list (images and videos mixed)
 * has priority; `image_items` (id + absolute URL) and `images` (file names)
 * remain as fallbacks for older responses.
 */
function productGallery(product) {
  const mixed = Array.isArray(product?.media) ? product.media : [];
  if (mixed.length) {
    return [...mixed]
      .sort((a, b) => (a.position || 0) - (b.position || 0) || (a.id || 0) - (b.id || 0))
      .map((item) => ({
        kind: item.kind === 'video' ? 'video' : 'image',
        url: item.url,
        poster: item.poster_url || '',
      }))
      .filter((item) => item.url);
  }

  const legacy = [...(product?.image_items || [])].sort(
    (a, b) => (a.position || 0) - (b.position || 0) || (a.id || 0) - (b.id || 0)
  );
  if (legacy.length) {
    return legacy.map((item) => ({ kind: 'image', url: item.url, poster: '' })).filter((i) => i.url);
  }

  return (product?.images || [])
    .map((name) => ({ kind: 'image', url: mediaUrl(name), poster: '' }))
    .filter((item) => item.url);
}

/* Store button: `click_url` goes through the backend (counts the click and
   redirects); `url` is the fallback. */
function storeTarget(link) {
  return link?.click_url || link?.url || '';
}

export function ProductPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { market } = useMarket();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [photo, setPhoto] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setNotFound(false);
    setPhoto(0);
    setProduct(null);

    // Public read: no panel token, so a logged-in editor does not open an
    // inactive product page as if a visitor.
    request(`/products/${id}/`, { auth: false })
      .then((record) => {
        if (!alive) return;
        setProduct(record);
        // Count the visit only after the page really opens — a 404 (inactive
        // or missing product) does not enter the statistics.
        trackProductView(id);
      })
      .catch(() => {
        if (!alive) return;
        setNotFound(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [id, market]);

  if (loading) {
    return (
      <>
        <Head title="Carregando produto | Gmoney Consultoria" />
        <section className="mx-auto max-w-[80rem] px-5 py-16">
          <p className="text-sm text-neutral-500">Carregando produto...</p>
        </section>
      </>
    );
  }

  if (notFound || !product) {
    return (
      <>
        <Head title="Produto não encontrado | Gmoney Consultoria" />
        <section className="mx-auto max-w-[80rem] px-5 py-16">
          <h1 className="text-2xl font-bold text-[#D4AF37]">Produto não encontrado</h1>
          <Link
            to="/produtos"
            className="mt-6 inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#D4AF37]/50 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-black"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} />
            Voltar ao catálogo
          </Link>
        </section>
      </>
    );
  }

  const gallery = productGallery(product);
  const activeIndex = Math.min(photo, Math.max(gallery.length - 1, 0));
  const activeItem = gallery[activeIndex];

  const specs = (product.specs || []).filter((spec) => spec && (spec.nome || spec.chave) && spec.valor);
  const links = (product.links || []).filter((link) => link && (link.loja || link.url));

  return (
    <>
      <Head
        title={`${product.nome} | Gmoney Consultoria`}
        description={`Especificações técnicas de ${product.nome}${
          product.marca ? ` da marca ${product.marca}` : ''
        }: ${product.resumo || ''}`}
      />

      {/* BACK BUTTON */}
      <section className="mx-auto max-w-[80rem] px-5 pt-10">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#D4AF37]/50 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-black active:scale-[0.98]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Voltar
        </button>
      </section>

      {/* Product -> Data sheet -> Where to buy */}
      <section className="mx-auto mt-8 grid max-w-[80rem] gap-8 px-5 lg:grid-cols-[3fr_4fr_3fr] lg:items-start">
        {/* COLUMN 1 — PRODUCT */}
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-neutral-500">Produto</p>

          <div className="mt-4 flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border border-neutral-900 bg-neutral-950">
            {activeItem ? (
              activeItem.kind === 'video' ? (
                <video
                  key={activeItem.url}
                  src={activeItem.url}
                  poster={activeItem.poster || undefined}
                  controls
                  playsInline
                  className="h-full w-full object-contain"
                />
              ) : (
                <img
                  src={activeItem.url}
                  alt={`${product.nome} foto ${activeIndex + 1}`}
                  className="h-full w-full object-contain"
                />
              )
            ) : (
              <div className="flex flex-col items-center gap-3 text-neutral-700">
                <Package className="h-12 w-12" strokeWidth={1} />
                <span className="text-center text-xs uppercase tracking-[0.3em]">
                  Sem imagem cadastrada
                </span>
              </div>
            )}
          </div>

          {gallery.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-3">
              {gallery.map((item, index) => (
                <button
                  key={`${item.kind}-${index}`}
                  type="button"
                  onClick={() => setPhoto(index)}
                  className={`relative h-16 w-16 overflow-hidden rounded-lg border transition ${
                    index === activeIndex
                      ? 'border-[#D4AF37]'
                      : 'border-neutral-900 hover:border-neutral-700'
                  }`}
                >
                  {item.kind === 'video' ? (
                    <>
                      <video
                        src={`${item.url}#t=0.1`}
                        poster={item.poster || undefined}
                        muted
                        playsInline
                        preload="metadata"
                        className="pointer-events-none h-full w-full object-cover"
                      />
                      <span className="absolute bottom-0 right-0 rounded-tl bg-black/70 px-1 text-[9px] font-semibold text-[#D4AF37]">
                        vídeo
                      </span>
                    </>
                  ) : (
                    <img
                      src={item.url}
                      alt={`Miniatura ${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* COLUMN 2 — DATA SHEET */}
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-neutral-500">Ficha técnica</p>

          <p className="mt-4 text-xs uppercase tracking-[0.3em] text-neutral-500">
            {product.marca}
            {product.categoria ? ` · ${product.categoria}` : ''}
          </p>

          <h1 className="mt-2 text-3xl font-black text-[#D4AF37] sm:text-4xl">{product.nome}</h1>

          {product.preco && <p className="mt-3 text-2xl font-black text-white">{product.preco}</p>}

          {product.resumo && (
            <p className="mt-4 text-base leading-relaxed text-neutral-300">{product.resumo}</p>
          )}

          <h2 className="mt-8 text-sm uppercase tracking-[0.3em] text-neutral-500">
            Especificações técnicas
          </h2>

          <dl className="mt-4 divide-y divide-neutral-900 border-y border-neutral-900">
            {specs.map((spec, index) => (
              <div key={index} className="flex justify-between gap-6 py-3 text-sm">
                <dt className="text-neutral-500">{spec.nome || spec.chave}</dt>
                <dd className="text-right font-medium text-neutral-100">{spec.valor}</dd>
              </div>
            ))}

            {specs.length === 0 && (
              <div className="py-3 text-sm text-neutral-600">Sem especificações cadastradas.</div>
            )}
          </dl>
        </div>

        {/* COLUMN 3 — WHERE TO BUY */}
        <aside>
          <p className="text-xs uppercase tracking-[0.35em] text-neutral-500">Onde comprar</p>

          <p className="mt-4 text-sm leading-relaxed text-neutral-500">
            Consulte o valor atualizado diretamente em cada loja.
          </p>

          <div className="mt-5 flex flex-col gap-3">
            {links.map((link, index) => (
              <a
                key={link.id || index}
                href={storeTarget(link) || '#'}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="flex min-h-[48px] items-center justify-between gap-3 rounded-lg border border-[#D4AF37]/50 px-4 text-sm font-semibold text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-black active:scale-[0.98]"
              >
                <span className="truncate">{link.loja}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {link.preco && <span className="text-xs font-medium opacity-80">{link.preco}</span>}
                  <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                </span>
              </a>
            ))}

            {links.length === 0 && (
              <p className="text-sm text-neutral-600">Sem links de compra cadastrados.</p>
            )}
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-neutral-600">
            Valores e disponibilidade são informados pelas próprias lojas e podem variar. Links
            podem gerar comissão para a GMONEY Consultoria sem custo adicional para você.
          </p>
        </aside>
      </section>

      {/* CLOSING NOTES */}
      {product.consideracoes && (
        <section className="mx-auto mt-14 max-w-[80rem] px-5">
          <div className="rounded-2xl border border-neutral-900 bg-neutral-950/70 p-6 sm:p-8">
            <h2 className="text-sm uppercase tracking-[0.3em] text-neutral-500">
              Considerações finais:
            </h2>
            <p className="mt-4 max-w-3xl whitespace-pre-line text-base leading-relaxed text-neutral-300">
              {product.consideracoes}
            </p>
          </div>
        </section>
      )}
    </>
  );
}