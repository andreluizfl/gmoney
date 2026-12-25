import React, { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, CalendarDays, Clock, Quote, User,
} from 'lucide-react';
import Head from '../components/Head';
import { useAsync } from '../lib/hooks';
import { useI18n } from '../lib/i18n';
import { fetchArticles, fetchArticleTags, fetchArticle, mediaUrl, formatDate } from '../lib/store';

/* Converte um link de YouTube/Vimeo em URL de embed; outro link retorna ''. */
function embedUrl(raw) {
  const url = String(raw || '').trim();
  if (!url) return '';

  const yt = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/i
  );
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;

  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;

  return '';
}

function ReadingMeta({ article }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
      {article.published_at && (
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" />
          {formatDate(article.published_at)}
        </span>
      )}
      {article.author_name && (
        <span className="inline-flex items-center gap-1.5">
          <User className="h-3.5 w-3.5" />
          {article.author_name}
        </span>
      )}
      {article.reading_minutes ? (
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {t('articles.readingTime', { n: article.reading_minutes })}
        </span>
      ) : null}
    </div>
  );
}

/* -------------------------- renderização dos blocos -------------------------- */

function Block({ block }) {
  const { t } = useI18n();
  const kind = block.kind || 'paragraph';
  const key = block.id || block.position;

  if (kind === 'divider') {
    return <hr key={key} className="my-8 border-t border-neutral-800" />;
  }

  if (kind === 'heading') {
    const level = Number(block.heading_level) || 2;
    const cls =
      level === 2
        ? 'mt-10 text-2xl font-bold text-[#D4AF37]'
        : level === 3
        ? 'mt-8 text-xl font-bold text-[#D4AF37]'
        : 'mt-6 text-lg font-semibold text-[#D4AF37]';
    const Tag = `h${Math.min(Math.max(level, 2), 4)}`;
    return (
      <Tag key={key} id={block.anchor || undefined} className={cls}>
        {block.text}
      </Tag>
    );
  }

  if (kind === 'paragraph') {
    return (
      <p key={key} className="mt-4 whitespace-pre-line text-base leading-relaxed text-neutral-300">
        {block.text}
      </p>
    );
  }

  if (kind === 'quote') {
    return (
      <blockquote
        key={key}
        className="my-6 flex gap-3 rounded-r-xl border-l-2 border-[#D4AF37] bg-[#D4AF37]/5 py-3 pl-4 pr-4"
      >
        <Quote className="mt-1 h-4 w-4 shrink-0 text-[#D4AF37]" strokeWidth={1.8} />
        <p className="whitespace-pre-line text-base italic leading-relaxed text-neutral-300">
          {block.text}
        </p>
      </blockquote>
    );
  }

  if (kind === 'list') {
    const items = Array.isArray(block.data?.items) ? block.data.items : [];
    if (!items.length) return null;
    return (
      <ul key={key} className="my-5 space-y-2">
        {items.map((item, i) => (
          <li key={i} className="flex gap-2 text-base leading-relaxed text-neutral-300">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4AF37]" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    );
  }

  if (kind === 'image') {
    if (!block.image_url) return null;
    return (
      <figure key={key} className="my-6">
        <img
          src={mediaUrl(block.image_url)}
          alt={block.image_alt || ''}
          className="w-full rounded-2xl border border-neutral-800 object-cover"
        />
        {block.image_caption && (
          <figcaption className="mt-2 text-center text-xs text-neutral-500">
            {block.image_caption}
          </figcaption>
        )}
      </figure>
    );
  }

  /* Texto + imagem: texto ao lado da imagem, que fica à esquerda ou à direita. */
  if (kind === 'text_image') {
    const lado = block.data?.image_side === 'left' ? 'left' : 'right';
    const url = block.image_url ? mediaUrl(block.image_url) : '';
    return (
      <figure
        key={key}
        className={`my-6 flex flex-col gap-4 sm:flex-row ${
          lado === 'left' ? '' : 'sm:flex-row-reverse'
        }`}
      >
        {url && (
          <img
            src={url}
            alt={block.image_alt || ''}
            className="w-full rounded-2xl border border-neutral-800 object-cover sm:w-1/2"
          />
        )}
        <figcaption className="flex-1">
          <p className="whitespace-pre-line text-base leading-relaxed text-neutral-300">
            {block.text}
          </p>
          {block.image_caption && (
            <p className="mt-2 text-xs text-neutral-500">{block.image_caption}</p>
          )}
        </figcaption>
      </figure>
    );
  }

  if (kind === 'video') {
    const embed = embedUrl(block.video_url);
    const file = block.video_file_url ? mediaUrl(block.video_file_url) : '';
    if (!embed && !file) return null;
    return (
      <div
        key={key}
        className="my-6 overflow-hidden rounded-2xl border border-neutral-800 bg-black"
      >
        {embed ? (
          <div className="aspect-video w-full">
            <iframe
              src={embed}
              title={block.text || 'Vídeo'}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full"
            />
          </div>
        ) : (
          <video src={file} controls playsInline className="w-full" />
        )}
      </div>
    );
  }

  /* Tabela: data.rows é uma lista de listas de células; a primeira linha pode
     ser o cabeçalho (data.has_header). */
  if (kind === 'table') {
    const rows = Array.isArray(block.data?.rows) ? block.data.rows : [];
    if (!rows.length) return null;
    const hasHeader = block.data?.has_header !== false;
    const head = hasHeader ? rows[0] : null;
    const body = hasHeader ? rows.slice(1) : rows;
    return (
      <div key={key} className="my-6 overflow-x-auto rounded-xl border border-neutral-800">
        <table className="w-full text-sm">
          {head && (
            <thead>
              <tr className="border-b border-neutral-800 bg-neutral-900/60 text-left text-xs uppercase tracking-wider text-neutral-400">
                {head.map((cell, i) => (
                  <th key={i} className="px-3 py-2 font-semibold">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {body.map((row, r) => (
              <tr key={r} className="border-b border-neutral-900 last:border-b-0">
                {row.map((cell, c) => (
                  <td key={c} className="px-3 py-2 text-neutral-300">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (kind === 'product' && block.product) {
    const p = block.product;
    return (
      <Link
        key={key}
        to={`/produtos?q=${encodeURIComponent(p.name || p.slug)}`}
        className="my-6 flex items-center justify-between gap-4 rounded-2xl border border-neutral-800 bg-neutral-950/70 p-4 transition hover:border-[#D4AF37]/60"
      >
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wider text-neutral-500">{p.brand || ''}</p>
          <p className="text-base font-bold text-neutral-100">{p.name}</p>
          {p.summary && (
            <p className="mt-1 line-clamp-2 text-xs text-neutral-500">{p.summary}</p>
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[#D4AF37]">
          {t('nav.products')}
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
        </span>
      </Link>
    );
  }

  if (kind === 'gift' && (block.gift || block.gift_panel_preview)) {
    const g = block.gift || block.gift_panel_preview;
    return (
      <div key={key} className="my-6">
        <Link
          to="/presentes"
          className="group flex items-center justify-between gap-4 rounded-2xl border border-[#D4AF37]/30 bg-[#D4AF37]/5 p-4 transition hover:border-[#D4AF37]"
        >
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wider text-neutral-500">
              {t('articles.giftBlockLabel')}
            </p>
            <p className="text-base font-bold text-neutral-100">{g.title}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D4AF37]">
            {t('articles.giftBlockCta')}
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
        </Link>
      </div>
    );
  }

  // Tipo desconhecido: mostra o texto se existir, para não perder conteúdo.
  if (block.text) {
    return (
      <p key={key} className="mt-4 whitespace-pre-line text-base leading-relaxed text-neutral-300">
        {block.text}
      </p>
    );
  }
  return null;
}

/* --------------------------------- listagem --------------------------------- */

const chipCls = (ativo) =>
  `rounded-full border px-3 py-1.5 text-xs transition ${
    ativo
      ? 'border-[#D4AF37] bg-[#D4AF37] font-semibold text-black'
      : 'border-neutral-800 text-neutral-400 hover:border-[#D4AF37]/60 hover:text-[#D4AF37]'
  }`;

/* Grade da listagem: 1 coluna no celular, 2 no tablet, 4 em telas largas. */
const GRID_ARTIGOS = 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4';

export function ArticlesPage() {
  const { t } = useI18n();
  const location = useLocation();
  const [tag, setTag] = useState(() => new URLSearchParams(location.search).get('tag') || '');
  const { data, loading, error, reload } = useAsync(
    () => fetchArticles(tag ? { tag } : undefined),
    [tag]
  );
  const { data: tagsData } = useAsync(() => fetchArticleTags(), []);

  const tags = tagsData || [];
  const lista = [...(data || [])]
    .filter((a) => a.is_published !== false)
    .sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')));

  return (
    <>
      <Head title={t('articles.metaTitle')} description={t('articles.metaDescription')} />

      <section className="mx-auto max-w-[64rem] px-5 pt-10">
        <p className="text-xs uppercase tracking-[0.35em] text-neutral-500">{t('articles.kicker')}</p>
        <h1 className="mt-2 text-3xl font-black text-[#D4AF37] sm:text-4xl">{t('nav.articles')}</h1>
        <p className="mt-2 text-sm text-neutral-500">{t('articles.subtitle')}</p>
      </section>

      {tags.length > 0 && (
        <section className="mx-auto max-w-[64rem] px-5 pt-6">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setTag('')} className={chipCls(tag === '')}>
              {t('common.all')}
            </button>
            {tags.map((item) => (
              <button
                key={item.slug}
                type="button"
                onClick={() => setTag(item.slug)}
                className={chipCls(tag === item.slug)}
              >
                {item.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-[64rem] px-5 py-10">
        {loading && (
          <div className={GRID_ARTIGOS}>
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-56 animate-pulse rounded-2xl border border-neutral-900 bg-neutral-900/60"
              />
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-900 bg-red-950/40 p-6 text-center">
            <p className="text-sm text-red-300">
              {t('articles.loadError', { error: error.message })}
            </p>
            <button onClick={reload} className="mt-3 text-xs text-[#D4AF37] underline underline-offset-4">
              {t('common.tryAgain')}
            </button>
          </div>
        )}

        {!loading && !error && lista.length === 0 && (
          <div className="rounded-xl border border-neutral-900 bg-neutral-950/70 p-10 text-center text-neutral-500">
            {tag ? t('articles.emptyTag') : t('articles.empty')}
          </div>
        )}

        {!loading && !error && lista.length > 0 && (
          <div className={GRID_ARTIGOS}>
            {lista.map((a) => (
              <Link
                key={a.slug || a.id}
                to={`/artigos/${a.slug || a.id}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-neutral-900 bg-neutral-950/70 transition hover:border-[#D4AF37]/50"
              >
                <div className="aspect-[16/9] w-full overflow-hidden bg-neutral-900">
                  {a.cover_url ? (
                    <img
                      src={mediaUrl(a.cover_url)}
                      alt={a.cover_alt || a.title}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>

                <div className="flex flex-1 flex-col p-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-neutral-500">
                    {a.published_at && <span>{formatDate(a.published_at)}</span>}
                    {a.reading_minutes ? <span>· {a.reading_minutes} min</span> : null}
                    {a.is_featured && (
                      <span className="rounded-full border border-[#D4AF37]/40 px-2 py-0.5 text-[10px] uppercase tracking-wide text-[#D4AF37]">
                        {t('articles.featured')}
                      </span>
                    )}
                  </div>

                  <h2 className="mt-1.5 text-base font-bold leading-snug text-neutral-100 transition group-hover:text-[#D4AF37]">
                    {a.title}
                  </h2>
                  {a.excerpt && (
                    <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-neutral-500">
                      {a.excerpt}
                    </p>
                  )}

                  <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37]">
                    {t('articles.readMore')}
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

/* ---------------------------------- detalhe ---------------------------------- */

export function ArticlePage() {
  const { t } = useI18n();
  const { id } = useParams();
  const { data: article, loading, error } = useAsync(() => fetchArticle(id), [id]);

  if (loading) {
    return (
      <section className="mx-auto max-w-[64rem] px-5 py-16 text-center">
        <p className="text-sm text-neutral-500">{t('common.loading')}</p>
      </section>
    );
  }

  if (error || !article || article.is_published === false) {
    return (
      <section className="mx-auto max-w-[64rem] px-5 py-16 text-center">
        <p className="text-neutral-400">
          {error ? t('articles.detailError', { error: error.message }) : t('articles.notFound')}
        </p>
        <Link to="/artigos" className="mt-4 inline-block text-sm text-[#D4AF37] underline underline-offset-4">
          {t('articles.backToArticles')}
        </Link>
      </section>
    );
  }

  const blocks = article.blocks || [];
  const toc = (article.toc || []).filter((item) => item.title);
  const cited = article.products || [];

  return (
    <>
      <Head
        title={`${article.title} | Gmoney Consultoria`}
        description={article.meta_description || article.excerpt || undefined}
      />
      <article className="mx-auto max-w-[48rem] px-5 pt-10">
        <Link
          to="/artigos"
          className="mb-6 inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#D4AF37]/50 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          {t('nav.articles')}
        </Link>

        <ReadingMeta article={article} />

        <h1 className="mt-3 text-3xl font-black leading-tight text-[#D4AF37] sm:text-4xl">
          {article.title}
        </h1>
        {article.excerpt && <p className="mt-3 text-base text-neutral-400">{article.excerpt}</p>}

        {article.cover_url && (
          <img
            src={mediaUrl(article.cover_url)}
            alt={article.cover_alt || article.title}
            className="mt-6 w-full rounded-2xl border border-neutral-800 object-cover"
          />
        )}

        {toc.length > 1 && (
          <nav className="mt-8 rounded-2xl border border-neutral-800 bg-neutral-950/70 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-neutral-500">
              {t('articles.toc')}
            </p>
            <ul className="mt-3 space-y-2">
              {toc.map((item, i) => (
                <li
                  key={item.anchor || i}
                  style={{ paddingLeft: Math.max(0, (Number(item.level) || 2) - 2) * 16 }}
                >
                  <a
                    href={item.anchor ? `#${item.anchor}` : '#'}
                    className="text-sm text-neutral-400 transition hover:text-[#D4AF37]"
                  >
                    {item.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div className="mt-8 pb-14">
          {blocks.map((b, i) => (
            <Block key={b.id || i} block={b} />
          ))}

          {blocks.length === 0 && (
            <p className="rounded-xl border border-dashed border-neutral-800 p-8 text-center text-sm text-neutral-500">
              {t('articles.noContent')}
            </p>
          )}
        </div>

        {cited.length > 0 && (
          <section className="mb-16 rounded-2xl border border-neutral-800 bg-neutral-950/70 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-neutral-500">
              {t('articles.citedProducts')}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {cited.map((p) => (
                <Link
                  key={p.slug}
                  to={`/produtos?q=${encodeURIComponent(p.name || p.slug)}`}
                  className="rounded-full border border-neutral-800 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
                >
                  {p.name}
                  {p.brand ? ` · ${p.brand}` : ''}
                </Link>
              ))}
            </div>
          </section>
        )}

        {article.tags?.length > 0 && (
          <div className="mb-16 flex flex-wrap gap-2">
            {article.tags.map((item) => (
              <Link
                key={item.slug}
                to={`/artigos?tag=${encodeURIComponent(item.slug)}`}
                className="rounded-full border border-neutral-800 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
              >
                {item.name}
              </Link>
            ))}
          </div>
        )}
      </article>
    </>
  );
}