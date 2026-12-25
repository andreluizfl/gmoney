import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Search, Package, ArrowLeft, ExternalLink } from 'lucide-react';
import Head from '../components/Head';
import { useAsync } from '../lib/hooks';
import { useI18n } from '../lib/i18n';
import {
  fetchPublicStores, fetchStoreProducts, productImage, mediaUrl, offerUrl,
} from '../lib/store';

function StoreTile({ store }) {
  const { t } = useI18n();
  const initials = (store.name || '')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const logo = mediaUrl(store.logo);

  return (
    <Link
      to={`/afiliadas/${store.slug}`}
      title={store.name}
      className="group relative flex aspect-square flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950/80 p-4 text-center transition hover:border-[#D4AF37]/60 hover:bg-neutral-900/60 active:scale-[0.98]"
    >
      {logo ? (
        <img src={logo} alt={store.name} className="h-20 w-20 rounded-lg object-contain" />
      ) : (
        <span className="grid h-20 w-20 place-items-center rounded-lg border border-[#D4AF37]/30 bg-neutral-900 text-2xl font-black text-[#D4AF37]">
          {initials}
        </span>
      )}

      <span className="text-xs font-semibold uppercase tracking-wide text-neutral-400 transition group-hover:text-[#D4AF37]">
        {t('stores.seeStore')}
      </span>

      <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 translate-y-2 whitespace-nowrap rounded-md border border-[#D4AF37]/40 bg-neutral-900 px-2.5 py-1 text-xs font-semibold text-[#D4AF37] opacity-0 shadow-lg transition duration-200 group-hover:translate-y-0 group-hover:opacity-100">
        {store.name}
      </span>
    </Link>
  );
}

export function AffiliatesPage() {
  const { t } = useI18n();
  const { data, loading, error, reload } = useAsync(() => fetchPublicStores(), []);
  // Loja desativada não aparece na lista pública.
  const stores = [...(data || [])]
    .filter((s) => s.is_active !== false)
    .sort((a, b) => (a.position || 0) - (b.position || 0));

  return (
    <>
      <Head title={t('stores.metaTitle')} />

      <section className="mx-auto max-w-[64rem] px-5 pt-10">
        <p className="text-xs uppercase tracking-[0.35em] text-neutral-500">{t('stores.kicker')}</p>
        <h1 className="mt-2 text-3xl font-black text-[#D4AF37] sm:text-4xl">{t('nav.stores')}</h1>
        <p className="mt-2 text-sm text-neutral-500">{t('stores.subtitle')}</p>
      </section>

      <section className="mx-auto max-w-[64rem] px-5 py-10">
        {loading && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div key={i} className="aspect-square animate-pulse rounded-xl border border-neutral-800 bg-neutral-900/60" />
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-900 bg-red-950/40 p-6 text-center">
            <p className="text-sm text-red-300">
              {t('stores.loadError', { error: error.message })}
            </p>
            <button onClick={reload} className="mt-3 text-xs text-[#D4AF37] underline underline-offset-4">
              {t('common.tryAgain')}
            </button>
          </div>
        )}

        {!loading && !error && stores.length === 0 && (
          <div className="rounded-xl border border-neutral-900 bg-neutral-950/70 p-10 text-center text-neutral-500">
            {t('stores.empty')}
          </div>
        )}

        {!loading && !error && stores.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {stores.map((store) => (
              <StoreTile key={store.id} store={store} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export function AffiliateStorePage() {
  const { t } = useI18n();
  const { id } = useParams();

  const [term, setTerm] = useState('');
  const [categoria, setCategoria] = useState('');

  const { data: storesData } = useAsync(() => fetchPublicStores(), []);
  const store = (storesData || []).find((s) => s.slug === id && s.is_active !== false);

  const { data: productsData, loading, error, reload } = useAsync(
    () => fetchStoreProducts(id),
    [id]
  );
  const todos = productsData || [];

  const categorias = useMemo(() => {
    const set = new Set();
    todos.forEach((p) => p.categoria && set.add(p.categoria));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [todos]);

  const items = useMemo(() => {
    const busca = term.trim().toLowerCase();
    return todos.filter((p) => {
      if (categoria && p.categoria !== categoria) return false;
      if (busca && ![p.nome, p.marca, p.resumo].join(' ').toLowerCase().includes(busca)) return false;
      return true;
    });
  }, [todos, term, categoria]);

  if (!store && storesData) {
    return (
      <section className="mx-auto max-w-[64rem] px-5 py-16 text-center">
        <p className="text-neutral-400">{t('stores.notFound')}</p>
        <Link to="/afiliadas" className="mt-4 inline-block text-sm text-[#D4AF37] underline underline-offset-4">
          {t('stores.backToStores')}
        </Link>
      </section>
    );
  }

  const logo = mediaUrl(store?.logo);

  return (
    <>
      <Head title={t('stores.storeTitle', { name: store?.name || t('nav.stores') })} />

      <section className="mx-auto max-w-[72rem] px-5 pt-10">
        <Link
          to="/afiliadas"
          className="mb-6 inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#D4AF37]/50 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          {t('stores.backToList')}
        </Link>

        <div className="flex items-center gap-4">
          {logo ? (
            <img src={logo} alt={store.name} className="h-16 w-16 rounded-xl object-contain" />
          ) : (
            <span className="grid h-16 w-16 place-items-center rounded-xl border border-[#D4AF37]/30 bg-neutral-900 text-xl font-black text-[#D4AF37]">
              {(store?.name || '--').slice(0, 2).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.35em] text-neutral-500">{t('stores.storeKicker')}</p>
            <h1 className="text-3xl font-black text-[#D4AF37]">{store?.name || '...'}</h1>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <form
            onSubmit={(e) => e.preventDefault()}
            className="flex flex-1 items-center gap-2 rounded-full border border-[#D4AF37]/40 bg-neutral-950/80 px-4 py-2 sm:max-w-md"
          >
            <Search className="h-5 w-5 shrink-0 text-[#D4AF37]" strokeWidth={1.75} />
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={t('products.filterPlaceholder')}
              className="min-h-[44px] w-full bg-transparent text-neutral-200 placeholder:text-neutral-600 outline-none"
            />
          </form>

          <select
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
            className="min-h-[44px] rounded-full border border-neutral-800 bg-neutral-950 px-4 text-sm text-neutral-300 outline-none focus:border-[#D4AF37]/60"
          >
            <option value="">{t('products.allCategories')}</option>
            {categorias.map((nome) => (
              <option key={nome} value={nome}>
                {nome}
              </option>
            ))}
          </select>

          {store?.website_url && (
            <a
              href={store.website_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-neutral-800 px-4 text-xs font-semibold uppercase tracking-wide text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
            >
              {t('stores.website')}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <p className="mt-3 text-sm text-neutral-500">
          {loading ? t('common.loading') : t('products.count', { n: items.length })}
        </p>
      </section>

      <section className="mx-auto max-w-[72rem] px-5 py-8">
        {error && (
          <div className="rounded-xl border border-red-900 bg-red-950/40 p-6 text-center">
            <p className="text-sm text-red-300">
              {t('stores.productsError', { error: error.message })}
            </p>
            <button onClick={reload} className="mt-3 text-xs text-[#D4AF37] underline underline-offset-4">
              {t('common.tryAgain')}
            </button>
          </div>
        )}

        {loading && <p className="text-sm text-neutral-500">{t('stores.loadingProducts')}</p>}

        {!loading && !error && items.length === 0 && (
          <div className="rounded-xl border border-neutral-900 bg-neutral-950/70 p-10 text-center text-neutral-500">
            {t('stores.emptyProducts')}
          </div>
        )}

        {!loading && !error && items.length > 0 && (
          <div className="divide-y divide-neutral-900 border-y border-neutral-900">
            {items.map((p) => {
              const thumb = productImage(p);
              const link = (p.links || []).find((l) => l.loja_slug === id) || p.links?.[0];
              const href = offerUrl(link);
              return (
                <div key={p.id} className="group flex items-center gap-4 py-3">
                  <div className="flex h-20 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-900 bg-neutral-950 transition group-hover:border-[#D4AF37]/40">
                    {thumb ? (
                      <img src={thumb} alt={p.nome} className="h-full w-full object-contain" />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-neutral-700">
                        <Package className="h-6 w-6" strokeWidth={1.25} />
                        <span className="text-[10px] uppercase tracking-wide">{p.categoria}</span>
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/produto/${p.id}`}
                      className="text-base font-semibold text-neutral-100 transition hover:text-[#D4AF37]"
                    >
                      {p.nome}
                    </Link>
                    {p.resumo && <p className="mt-1 line-clamp-1 text-sm text-neutral-500">{p.resumo}</p>}
                    <p className="mt-1 text-xs text-neutral-600">
                      {p.marca} · {p.categoria}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-[#D4AF37]">{link?.preco || p.preco}</p>
                    {href && (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs text-neutral-400 underline underline-offset-4 hover:text-[#D4AF37]"
                      >
                        {t('products.seeOffer')}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}