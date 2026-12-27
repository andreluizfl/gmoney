import React, { useMemo, useState } from 'react';
import { useAsync } from '../../lib/hooks';
import {
  listArticles, fetchArticle, createArticle, updateArticle, deleteArticle, formatDate,
  uploadBlockImage, removeBlockImage, uploadBlockVideo, removeBlockVideo,
} from '../../lib/store';
import { mediaUrl } from '../../lib/api';
import {
  inputCls, labelCls, btnGold, btnGhost, Modal, SectionHeader, ErrorBox, PendingEndpoint,
} from './ui';
import { ConfirmDialog } from './dialogs';

/* Contrato real do backend (articles/serializers.py + articles/models.py):
   ArticleWriteSerializer ....... title*, slug, excerpt, cover_image, cover_alt,
                                  is_published, published_at (somente leitura),
                                  is_featured, meta_title, meta_description,
                                  tags[], blocks[]
   ArticleBlockWriteSerializer .. id, kind*, anchor, heading_level, text, data,
                                  image, image_alt, image_caption, video_url,
                                  video_file, product, gift
   ArticleListSerializer ........ id, slug, title, excerpt, cover_url, cover_alt,
                                  author_name, is_published, published_at,
                                  is_featured, reading_minutes, tags[]
   Mídia dos blocos ............. enviada após o bloco existir:
                                  POST /api/articles/{slug}/blocks/{id}/image/
                                  POST /api/articles/{slug}/blocks/{id}/video/ */

const BLOCOS = [
  { kind: 'paragraph', label: 'Parágrafo' },
  { kind: 'heading', label: 'Seção' },
  { kind: 'quote', label: 'Citação' },
  { kind: 'list', label: 'Lista' },
  { kind: 'text_image', label: 'Texto + imagem' },
  { kind: 'image', label: 'Imagem' },
  { kind: 'video', label: 'Vídeo' },
  { kind: 'table', label: 'Tabela' },
  { kind: 'divider', label: 'Divisor' },
];

const BLOCO_LABEL = {
  ...Object.fromEntries(BLOCOS.map((b) => [b.kind, b.label])),
  product: 'Produto',
  gift: 'Carrossel de presentes',
};

const STATUS_OPTIONS = [
  { value: 'publicado', label: 'Publicado' },
  { value: 'nao_publicado', label: 'Não publicado' },
  { value: 'todos', label: 'Ambos' },
];

let seq = 0;
const novaChave = () => `b${Date.now()}${seq++}`;

function blocoVazio(kind) {
  return {
    key: novaChave(),
    id: null,
    kind,
    text: '',
    heading_level: 2,
    items: '',
    rows: [
      ['', ''],
      ['', ''],
    ],
    has_header: true,
    image_side: 'right',
    video_url: '',
    video_url_atual: '',
    image_url: '',
    image_alt: '',
    image_caption: '',
    product: '',
    gift: '',
    productNome: '',
    giftTitulo: '',
    imageFile: null,
    imageRemove: false,
    videoFile: null,
    videoRemove: false,
  };
}

function blocoDoBackend(b) {
  const items = b.data && Array.isArray(b.data.items) ? b.data.items.join('\n') : '';
  const giftObj = b.gift || b.gift_panel_preview || null;

  /* Tabela: data.rows é uma lista de listas de células. Retangulariza para a
     grade do editor não quebrar se o backend devolver linhas de tamanhos
     diferentes. */
  const linhas = b.data && Array.isArray(b.data.rows) ? b.data.rows : [];
  const colunas = linhas.reduce(
    (max, row) => Math.max(max, Array.isArray(row) ? row.length : 0),
    0
  );
  const rows = linhas.length
    ? linhas.map((row) => {
        const cells = Array.isArray(row)
          ? row.map((cell) => (cell === null || cell === undefined ? '' : String(cell)))
          : [];
        while (cells.length < colunas) cells.push('');
        return cells;
      })
    : [
        ['', ''],
        ['', ''],
      ];

  return {
    key: novaChave(),
    id: b.id || null,
    kind: b.kind || 'paragraph',
    text: b.text || '',
    heading_level: b.heading_level || 2,
    items,
    rows,
    has_header: b.data && b.data.has_header === false ? false : true,
    image_side: b.data && b.data.image_side === 'left' ? 'left' : 'right',
    video_url: b.video_url || '',
    video_url_atual: b.video_file_url || '',
    image_url: b.image_url || '',
    image_alt: b.image_alt || '',
    image_caption: b.image_caption || '',
    product: b.product?.slug || '',
    gift: giftObj?.slug || '',
    productNome: b.product?.name || '',
    giftTitulo: giftObj?.title || '',
    imageFile: null,
    imageRemove: false,
    videoFile: null,
    videoRemove: false,
  };
}

function blocoParaPayload(b) {
  const id = b.id ? { id: b.id } : {};

  if (b.kind === 'divider') return { kind: 'divider', ...id };

  if (b.kind === 'list') {
    const items = String(b.items || '')
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean);
    if (!items.length) return null;
    return { kind: 'list', text: '', data: { items }, ...id };
  }

  if (b.kind === 'image') {
    if (!b.imageFile && !b.image_url && !b.imageRemove) return null;
    return {
      kind: 'image',
      image_alt: String(b.image_alt || '').trim(),
      image_caption: String(b.image_caption || '').trim(),
      ...id,
    };
  }

  /* Texto + imagem: o texto é obrigatório; a imagem vai pelo endpoint de
     mídia do bloco, depois que o bloco existir. A posição fica em data. */
  if (b.kind === 'text_image') {
    const texto = String(b.text || '').trim();
    if (!texto) return null;
    return {
      kind: 'text_image',
      text: texto,
      data: { image_side: b.image_side === 'left' ? 'left' : 'right' },
      image_alt: String(b.image_alt || '').trim(),
      image_caption: String(b.image_caption || '').trim(),
      ...id,
    };
  }

  /* Tabela: linhas vazias são descartadas e todas ficam com o mesmo número de
     colunas. data.rows é o formato lido pelo site. */
  if (b.kind === 'table') {
    const linhas = (b.rows || [])
      .map((row) => (row || []).map((cell) => String(cell ?? '').trim()))
      .filter((row) => row.some((cell) => cell !== ''));
    if (!linhas.length) return null;
    const colunas = linhas.reduce((max, row) => Math.max(max, row.length), 0);
    const rows = linhas.map((row) => [...row, ...Array(colunas - row.length).fill('')]);
    return {
      kind: 'table',
      data: { rows, has_header: b.has_header !== false },
      ...id,
    };
  }

  if (b.kind === 'video') {
    const url = String(b.video_url || '').trim();
    if (!url && !b.videoFile && !b.video_url_atual) return null;
    return { kind: 'video', video_url: url, ...id };
  }

  if (b.kind === 'product') {
    return b.product ? { kind: 'product', product: b.product, ...id } : null;
  }

  if (b.kind === 'gift') {
    return b.gift ? { kind: 'gift', gift: b.gift, ...id } : null;
  }

  const texto = String(b.text || '').trim();
  if (!texto) return null;

  if (b.kind === 'heading') {
    return { kind: 'heading', text: texto, heading_level: Number(b.heading_level) || 2, ...id };
  }

  return { kind: b.kind, text: texto, ...id };
}

function previewImagemBloco(b) {
  if (b.imageFile) return URL.createObjectURL(b.imageFile);
  if (b.imageRemove) return '';
  return b.image_url ? mediaUrl(b.image_url) : '';
}

/* Campos de imagem do bloco (usados pelo bloco Imagem e pelo Texto + imagem).
   O arquivo sobe em requisição própria, depois que o bloco existe. */
function CamposImagem({ bloco: b, onChange }) {
  const preview = previewImagemBloco(b);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="h-24 w-40 shrink-0 overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
          {preview ? (
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-[11px] text-neutral-600">
              sem imagem
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input
            type="file"
            accept="image/*"
            onChange={(e) =>
              onChange({ imageFile: e.target.files?.[0] || null, imageRemove: false })
            }
            className="text-xs text-neutral-400"
          />
          {(b.image_url || b.imageFile) && (
            <button
              type="button"
              onClick={() => onChange({ imageFile: null, imageRemove: true })}
              className="w-fit rounded-lg border border-red-900 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/60"
            >
              Remover imagem
            </button>
          )}
        </div>
      </div>
      {b.imageRemove && (
        <p className="text-[11px] text-yellow-400">
          A imagem será removida do bloco (e do servidor) ao salvar.
        </p>
      )}
      <input
        className={inputCls}
        value={b.image_alt}
        onChange={(e) => onChange({ image_alt: e.target.value })}
        placeholder="Texto alternativo (acessibilidade e SEO)"
      />
      <input
        className={inputCls}
        value={b.image_caption}
        onChange={(e) => onChange({ image_caption: e.target.value })}
        placeholder="Legenda da imagem (opcional)"
      />
    </div>
  );
}

/* ------------------------------- formulário ------------------------------- */

function ArticleForm({ initial, onCancel, onSave }) {
  const [form, setForm] = useState(() => ({
    title: initial?.title || '',
    slug: initial?.slug || '',
    excerpt: initial?.excerpt || '',
    cover_alt: initial?.cover_alt || '',
    is_published: Boolean(initial?.is_published),
    is_featured: Boolean(initial?.is_featured),
    meta_title: initial?.meta_title || '',
    meta_description: initial?.meta_description || '',
    tags: (initial?.tags || [])
      .map((t) => (typeof t === 'string' ? t : t.name || t.slug || ''))
      .join(', '),
  }));

  const [blocos, setBlocos] = useState(() => (initial?.blocks || []).map(blocoDoBackend));
  const [coverFile, setCoverFile] = useState(null);
  const [coverRemove, setCoverRemove] = useState(false);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const coverPreview = useMemo(() => {
    if (coverFile) return URL.createObjectURL(coverFile);
    if (coverRemove) return '';
    return initial?.cover_url ? mediaUrl(initial.cover_url) : '';
  }, [coverFile, coverRemove, initial]);

  const addBloco = (kind) => setBlocos((prev) => [...prev, blocoVazio(kind)]);
  const setBloco = (key, patch) =>
    setBlocos((prev) => prev.map((b) => (b.key === key ? { ...b, ...patch } : b)));
  const removeBloco = (key) => setBlocos((prev) => prev.filter((b) => b.key !== key));
  const moveBloco = (i, dir) =>
    setBlocos((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  /* ------------------------------ tabela ------------------------------ */

  const setTabela = (key, fn) =>
    setBlocos((prev) =>
      prev.map((b) => (b.key === key ? { ...b, rows: fn(b.rows || []) } : b))
    );

  const addLinhaTabela = (key) =>
    setTabela(key, (rows) => {
      const colunas = rows.length ? Math.max(...rows.map((r) => (r || []).length)) : 2;
      return [...rows, Array.from({ length: Math.max(colunas, 1) }, () => '')];
    });

  const addColunaTabela = (key) =>
    setTabela(key, (rows) =>
      rows.length ? rows.map((r) => [...(r || []), '']) : [['', '']]
    );

  const removeLinhaTabela = (key, index) =>
    setTabela(key, (rows) => (rows.length <= 1 ? rows : rows.filter((_, i) => i !== index)));

  const setCelulaTabela = (key, rowIndex, colIndex, value) =>
    setTabela(key, (rows) =>
      rows.map((r, i) =>
        i === rowIndex ? (r || []).map((cell, c) => (c === colIndex ? value : cell)) : r
      )
    );

  async function submit(e) {
    e.preventDefault();
    setError(null);

    if (!form.title.trim()) {
      setError('Informe o título do artigo.');
      return;
    }

    const preparados = blocos
      .map((b) => ({ bloco: b, payload: blocoParaPayload(b) }))
      .filter((x) => x.payload);
    const payloadBlocos = preparados.map((x) => x.payload);

    if (form.is_published && payloadBlocos.length === 0) {
      setError('Artigo publicado precisa de conteúdo: adicione ao menos um bloco preenchido.');
      return;
    }

    const temMidiaPendente = preparados.some(({ bloco }) => bloco.imageFile || bloco.videoFile);
    const querPublicar = Boolean(form.is_published);

    const payload = {
      title: form.title.trim(),
      excerpt: form.excerpt.trim(),
      cover_alt: form.cover_alt.trim(),
      // Com mídia para subir, o artigo é gravado despublicado e só é publicado
      // depois que os arquivos dos blocos estiverem no servidor.
      is_published: temMidiaPendente ? false : querPublicar,
      is_featured: Boolean(form.is_featured),
      meta_title: form.meta_title.trim(),
      meta_description: form.meta_description.trim(),
      tags: form.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      blocks: payloadBlocos,
    };

    const slugInput = form.slug.trim();
    if (slugInput && slugInput !== (initial?.slug || '')) payload.slug = slugInput;

    setSaving(true);
    try {
      const salvo = initial
        ? await updateArticle(initial.slug, payload)
        : await createArticle(payload);

      const slugFinal = salvo?.slug || initial?.slug || slugInput;

      // A capa vai em requisição própria (multipart), porque cover_image é
      // ImageField e não aceita nome de arquivo ou URL em JSON.
      if (coverFile) {
        const fd = new FormData();
        fd.append('cover_image', coverFile);
        await updateArticle(slugFinal, fd);
      } else if (coverRemove && initial?.cover_url) {
        await updateArticle(slugFinal, { cover_image: null });
      }

      // Os blocos devolvidos pelo backend seguem a mesma ordem enviada.
      const blocosSalvos = salvo?.blocks || [];
      for (let i = 0; i < preparados.length; i += 1) {
        const { bloco } = preparados[i];
        const id = blocosSalvos[i]?.id;
        if (!id) continue;
        if (bloco.imageFile) await uploadBlockImage(slugFinal, id, bloco.imageFile);
        else if (bloco.imageRemove) await removeBlockImage(slugFinal, id);
        if (bloco.videoFile) await uploadBlockVideo(slugFinal, id, bloco.videoFile);
        else if (bloco.videoRemove) await removeBlockVideo(slugFinal, id);
      }

      if (temMidiaPendente && querPublicar) {
        await updateArticle(slugFinal, { is_published: true });
      }

      onSave();
    } catch (e2) {
      setError(e2);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorBox error={error} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={labelCls}>Título *</label>
          <input className={inputCls} value={form.title} onChange={(e) => set('title', e.target.value)} />
        </div>

        <div>
          <label className={labelCls}>Slug (opcional)</label>
          <input
            className={inputCls}
            value={form.slug}
            onChange={(e) => set('slug', e.target.value)}
            placeholder="gerado automaticamente"
          />
        </div>

        <div>
          <label className={labelCls}>Publicação</label>
          <label className="flex min-h-[42px] items-center gap-2 text-sm text-neutral-300">
            <input
              type="checkbox"
              checked={form.is_published}
              onChange={(e) => set('is_published', e.target.checked)}
              className="h-4 w-4 accent-[#D4AF37]"
            />
          Publicado (visível no site)
          </label>
          <p className="mt-1 text-[11px] text-neutral-600">
            {initial?.published_at
              ? `Publicado em ${formatDate(initial.published_at)} — data registrada pelo sistema.`
              : 'A data de publicação é registrada automaticamente pelo sistema.'}
          </p>
        </div>

        <div className="sm:col-span-2">
          <label className={labelCls}>Resumo</label>
          <input className={inputCls} value={form.excerpt} onChange={(e) => set('excerpt', e.target.value)} />
          <p className="mt-1 text-[11px] text-neutral-600">
            Se ficar vazio, o backend usa o início do primeiro parágrafo.
          </p>
        </div>

        <div>
          <label className={labelCls}>Palavras-chave / tags</label>
          <input
            className={inputCls}
            value={form.tags}
            onChange={(e) => set('tags', e.target.value)}
            placeholder="geladeira, consumo, inox"
          />
          <p className="mt-1 text-[11px] text-neutral-600">
            Separe por vírgula. Elas viram filtros no topo da página de Artigos.
          </p>
        </div>

        {/* CAPA */}
        <div className="sm:col-span-2 rounded-lg border border-neutral-800 p-3">
          <label className={labelCls}>Capa</label>
          <div className="flex items-center gap-3">
            <div className="h-20 w-32 shrink-0 overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
              {coverPreview ? (
                <img src={coverPreview} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-[11px] text-neutral-600">
                  sem capa
                </span>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  setCoverFile(e.target.files?.[0] || null);
                  setCoverRemove(false);
                }}
                className="text-xs text-neutral-400"
              />
              {(initial?.cover_url || coverFile) && (
                <button
                  type="button"
                  onClick={() => {
                    setCoverFile(null);
                    setCoverRemove(true);
                  }}
                  className="w-fit rounded-lg border border-red-900 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/60"
                >
                  Remover capa
                </button>
              )}
            </div>
          </div>
          {coverRemove && (
            <p className="mt-2 text-[11px] text-yellow-400">A capa será removida ao salvar.</p>
          )}
          <div className="mt-3">
            <label className={labelCls}>Texto alternativo da capa</label>
            <input
              className={inputCls}
              value={form.cover_alt}
              onChange={(e) => set('cover_alt', e.target.value)}
              placeholder="Descrição curta da imagem"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-neutral-300 sm:col-span-2">
          <input
            type="checkbox"
            checked={form.is_featured}
            onChange={(e) => set('is_featured', e.target.checked)}
            className="h-4 w-4 accent-[#D4AF37]"
          />
          Destacar na home (artigo em destaque)
        </label>

        <div>
          <label className={labelCls}>Meta title (SEO)</label>
          <input
            className={inputCls}
            value={form.meta_title}
            onChange={(e) => set('meta_title', e.target.value)}
          />
        </div>
        <div>
          <label className={labelCls}>Meta description (SEO)</label>
          <input
            className={inputCls}
            value={form.meta_description}
            onChange={(e) => set('meta_description', e.target.value)}
          />
        </div>
      </div>

      {/* CONTEÚDO */}
      <div className="rounded-xl border border-neutral-800 bg-neutral-950/40">
        {/* TOOLBOX FIXO: os botões ficam sempre à vista; o conteúdo rola abaixo */}
        <div className="sticky top-0 z-10 rounded-t-xl border-b border-neutral-800 bg-neutral-900/95 p-3 backdrop-blur">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label className={labelCls}>Conteúdo do artigo</label>
            <span className="text-[11px] text-neutral-500">{blocos.length} bloco(s)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {BLOCOS.map((b) => (
              <button
                key={b.kind}
                type="button"
                onClick={() => addBloco(b.kind)}
                className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:border-[#D4AF37] hover:text-[#D4AF37]"
              >
                + {b.label}
              </button>
            ))}
          </div>
        </div>

        {/* JANELA ROLÁVEL: o conteúdo cresce aqui dentro, sem empurrar a barra */}
        <div className="max-h-[55vh] min-h-[180px] space-y-3 overflow-y-auto p-3">
          {blocos.map((b, i) => (
            <div key={b.key} className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                  {BLOCO_LABEL[b.kind] || b.kind}
                </span>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    disabled={i === 0}
                    onClick={() => moveBloco(i, -1)}
                    className="rounded border border-neutral-700 px-2 py-0.5 text-neutral-400 disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={i === blocos.length - 1}
                    onClick={() => moveBloco(i, 1)}
                    className="rounded border border-neutral-700 px-2 py-0.5 text-neutral-400 disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBloco(b.key)}
                    className="rounded border border-red-900 px-2 py-0.5 text-red-400"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {b.kind === 'paragraph' && (
                <textarea
                  rows={4}
                  className={inputCls}
                  value={b.text}
                  onChange={(e) => setBloco(b.key, { text: e.target.value })}
                  placeholder="Texto do parágrafo"
                />
              )}

              {b.kind === 'heading' && (
                <div className="grid gap-2 sm:grid-cols-[1fr_110px]">
                  <input
                    className={inputCls}
                    value={b.text}
                    onChange={(e) => setBloco(b.key, { text: e.target.value })}
                    placeholder="Título da seção"
                  />
                  <select
                    className={inputCls}
                    value={b.heading_level}
                    onChange={(e) => setBloco(b.key, { heading_level: Number(e.target.value) })}
                  >
                    <option value={2}>H2</option>
                    <option value={3}>H3</option>
                    <option value={4}>H4</option>
                  </select>
                </div>
              )}

              {b.kind === 'quote' && (
                <textarea
                  rows={3}
                  className={inputCls}
                  value={b.text}
                  onChange={(e) => setBloco(b.key, { text: e.target.value })}
                  placeholder="Texto da citação"
                />
              )}

              {b.kind === 'list' && (
                <textarea
                  rows={4}
                  className={inputCls}
                  value={b.items}
                  onChange={(e) => setBloco(b.key, { items: e.target.value })}
                  placeholder={'Um item por linha\nSegundo item\nTerceiro item'}
                />
              )}

              {b.kind === 'text_image' && (
                <div className="space-y-3">
                  <div>
                    <label className={labelCls}>Texto ao lado da imagem *</label>
                    <textarea
                      rows={6}
                      className={inputCls}
                      value={b.text}
                      onChange={(e) => setBloco(b.key, { text: e.target.value })}
                      placeholder="Escreva o texto que acompanha a imagem"
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Posição da imagem</label>
                    <div className="flex gap-2">
                      {[
                        { value: 'left', label: 'Imagem à esquerda' },
                        { value: 'right', label: 'Imagem à direita' },
                      ].map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setBloco(b.key, { image_side: opt.value })}
                          aria-pressed={b.image_side === opt.value}
                          className={`flex-1 rounded-lg border px-3 py-2 text-xs transition ${
                            b.image_side === opt.value
                              ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#D4AF37]'
                              : 'border-neutral-700 text-neutral-400 hover:border-[#D4AF37]/50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <CamposImagem bloco={b} onChange={(patch) => setBloco(b.key, patch)} />
                </div>
              )}

              {b.kind === 'image' && (
                <CamposImagem bloco={b} onChange={(patch) => setBloco(b.key, patch)} />
              )}

              {b.kind === 'video' && (
                <div className="space-y-2">
                  <input
                    className={inputCls}
                    value={b.video_url}
                    onChange={(e) => setBloco(b.key, { video_url: e.target.value })}
                    placeholder="https://www.youtube.com/watch?v=..."
                  />
                  <div className="flex flex-col gap-2">
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) =>
                        setBloco(b.key, {
                          videoFile: e.target.files?.[0] || null,
                          videoRemove: false,
                        })
                      }
                      className="text-xs text-neutral-400"
                    />
                    {(b.video_url_atual || b.videoFile) && (
                      <button
                        type="button"
                        onClick={() => setBloco(b.key, { videoFile: null, videoRemove: true })}
                        className="w-fit rounded-lg border border-red-900 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/60"
                      >
                        Remover vídeo enviado
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-neutral-600">
                    Informe uma URL (YouTube/Vimeo/outro link) ou envie um arquivo de vídeo.
                  </p>
                </div>
              )}

              {b.kind === 'table' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => addLinhaTabela(b.key)}
                      className="rounded border border-neutral-700 px-2 py-0.5 text-neutral-300 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                    >
                      + Linha
                    </button>
                    <button
                      type="button"
                      onClick={() => addColunaTabela(b.key)}
                      className="rounded border border-neutral-700 px-2 py-0.5 text-neutral-300 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                    >
                      + Coluna
                    </button>
                    <label className="ml-auto flex items-center gap-2 text-neutral-300">
                      <input
                        type="checkbox"
                        checked={b.has_header !== false}
                        onChange={(e) => setBloco(b.key, { has_header: e.target.checked })}
                        className="h-4 w-4 accent-[#D4AF37]"
                      />
                      Primeira linha é cabeçalho
                    </label>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-neutral-800">
                    <table className="w-full text-xs">
                      <tbody>
                        {(b.rows || []).map((row, r) => (
                          <tr key={r} className="border-b border-neutral-800 last:border-b-0">
                            <td className="w-8 border-r border-neutral-800 bg-neutral-950/60 px-1 text-center text-[10px] text-neutral-500">
                              {r + 1}
                            </td>
                            {(row || []).map((cell, c) => (
                              <td key={c} className="border-r border-neutral-800 p-1 last:border-r-0">
                                <input
                                  className="w-full min-w-[90px] rounded bg-transparent px-2 py-1 text-xs text-neutral-100 focus:bg-neutral-800 focus:outline-none"
                                  value={cell}
                                  onChange={(e) => setCelulaTabela(b.key, r, c, e.target.value)}
                                  placeholder={
                                    r === 0 && b.has_header !== false ? `Coluna ${c + 1}` : ''
                                  }
                                />
                              </td>
                            ))}
                            <td className="w-8 text-center">
                              <button
                                type="button"
                                onClick={() => removeLinhaTabela(b.key, r)}
                                disabled={(b.rows || []).length <= 1}
                                className="px-1 text-red-400 disabled:opacity-30"
                                title="Remover linha"
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <p className="text-[11px] text-neutral-600">
                    Edite cada célula na grade. Linhas vazias são descartadas ao salvar; todas as
                    linhas ficam com o mesmo número de colunas.
                  </p>
                </div>
              )}

              {b.kind === 'product' && (
                <p className="text-[11px] text-neutral-500">
                  Bloco de produto{b.productNome ? `: ${b.productNome}` : ''}. Editável apenas no
                  Django admin; será preservado ao salvar.
                </p>
              )}

              {b.kind === 'gift' && (
                <p className="text-[11px] text-neutral-500">
                  Carrossel de presentes{b.giftTitulo ? `: ${b.giftTitulo}` : ''}. Editável apenas no
                  Django admin; será preservado ao salvar.
                </p>
              )}

              {b.kind === 'divider' && (
                <p className="text-[11px] text-neutral-600">
                  Linha divisória — não precisa de conteúdo.
                </p>
              )}
            </div>
          ))}

          {blocos.length === 0 && (
            <p className="rounded-lg border border-dashed border-neutral-800 p-4 text-center text-xs text-neutral-500">
              Use os botões acima para adicionar parágrafos, seções, citações, listas, texto + imagem,
              imagens, vídeos, tabelas e divisores.
            </p>
          )}
        </div>
      </div>

      <div className="flex gap-3">
        <button type="submit" disabled={saving} className={btnGold}>
          {saving ? 'Salvando...' : initial ? 'Salvar alterações' : 'Criar artigo'}
        </button>
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/* -------------------------------- listagem -------------------------------- */

export default function ArticlesSection() {
  const { data, loading, error, reload } = useAsync(() => listArticles(), []);
  const [editing, setEditing] = useState(undefined); // undefined | objeto de detalhe
  const [editLoading, setEditLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState(null);

  /* Filtros da lista */
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');

  /* Ordem de criação: o artigo mais recente aparece primeiro. */
  const lista = useMemo(
    () =>
      [...(data || [])].sort((a, b) =>
        String(b.created_at || '').localeCompare(String(a.created_at || ''))
      ),
    [data]
  );

  const visible = useMemo(() => {
    let itens = lista;

    if (statusFilter === 'publicado') itens = itens.filter((a) => a.is_published);
    if (statusFilter === 'nao_publicado') itens = itens.filter((a) => !a.is_published);

    const termo = search.trim().toLowerCase();
    if (termo) itens = itens.filter((a) => String(a.title || '').toLowerCase().includes(termo));

    return itens;
  }, [lista, statusFilter, search]);

  const hasFilter = statusFilter !== 'todos' || Boolean(search.trim());

  function limparFiltros() {
    setSearch('');
    setStatusFilter('todos');
  }

  const pending = error && (error.status === 404 || error.status === 405);

  if (pending) {
    return (
      <section className="space-y-4">
        <SectionHeader title="Artigos" subtitle="Blog do site." />
        <PendingEndpoint
          path="/api/articles/"
          expected={['id', 'slug', 'title', 'excerpt', 'cover_url', 'is_published', 'published_at', 'blocks[]']}
        />
      </section>
    );
  }

  function flash(texto) {
    setMsg(texto);
    setTimeout(() => setMsg(''), 3000);
  }

  // A listagem não traz os blocos; o detalhe é buscado antes de abrir o editor.
  async function abrirEdicao(a) {
    setErr(null);
    setEditLoading(true);
    try {
      const detalhe = await fetchArticle(a.slug, { auth: true });
      setEditing(detalhe);
    } catch (e2) {
      setErr(e2);
    } finally {
      setEditLoading(false);
    }
  }

  function pedirExclusao(a) {
    setErr(null);
    setDeleteErr(null);
    setDeleting(a);
  }

  function cancelarExclusao() {
    if (deleteBusy) return;
    setDeleting(null);
    setDeleteErr(null);
  }

  async function confirmarExclusao() {
    if (!deleting || deleteBusy) return;
    setDeleteErr(null);
    setDeleteBusy(true);
    try {
      await deleteArticle(deleting.slug || deleting.id);
      setDeleting(null);
      flash('Artigo excluído.');
      reload();
    } catch (e2) {
      setDeleteErr(e2);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <section className="space-y-6">
      <SectionHeader
        title="Artigos"
        subtitle={
          hasFilter
            ? `${visible.length} de ${lista.length} artigo(s)`
            : `${lista.length} cadastrado(s) — por ordem de criação`
        }
        action={
          <div className="flex items-center gap-2">
            {editLoading && 'Abrindo...'}
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por título..."
              className="w-44 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <button onClick={() => setEditing(null)} className={btnGold}>
              + Novo artigo
            </button>
          </div>
        }
      />

      {/* FILTROS */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <fieldset className="flex items-center gap-3">
          <legend className="sr-only">Publicação</legend>
          Publicação
          {STATUS_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                statusFilter === option.value
                  ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#D4AF37]'
                  : 'border-neutral-700 text-neutral-400 hover:border-[#D4AF37]/50'
              }`}
            >
              <input
                type="radio"
                name="filter-article-status"
                value={option.value}
                checked={statusFilter === option.value}
                onChange={() => setStatusFilter(option.value)}
                className="h-3.5 w-3.5 accent-[#D4AF37]"
              />
              {option.label}
            </label>
          ))}
        </fieldset>

        {hasFilter && (
          <button
            type="button"
            onClick={limparFiltros}
            className="shrink-0 text-xs text-neutral-400 underline underline-offset-4 transition hover:text-[#D4AF37]"
          >
            Limpar filtros
          </button>
        )}
      </div>

      {msg && <p className="text-xs text-green-400">{msg}</p>}
      <ErrorBox error={err || error} />

      {loading ? (
        <p className="text-sm text-neutral-500">Carregando artigos...</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-4 pr-3">Título</th>
                <th className="py-2 pr-3">Publicação</th>
                <th className="py-2 pr-3">Publicado em</th>
                <th className="py-2 pr-3">Destaque</th>
                <th className="py-2 pr-3">Leitura</th>
                <th className="py-2 pr-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((a) => (
                <tr key={a.slug || a.id} className="border-b border-neutral-900 hover:bg-neutral-900/40">
                  <td className="py-3 pl-4 pr-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-16 shrink-0 overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
                        {a.cover_url && (
                          <img src={mediaUrl(a.cover_url)} alt="" className="h-full w-full object-cover" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-neutral-100">{a.title}</p>
                        <p className="font-mono text-[11px] text-neutral-500">{a.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] ${
                        a.is_published
                          ? 'bg-green-950/60 text-green-400'
                          : 'bg-neutral-800 text-neutral-300'
                      }`}
                    >
                      {a.is_published ? 'Publicado' : 'Não publicado'}
                    </span>
                  </td>
                  <td className="py-3 pr-3 text-neutral-400">
                    {a.published_at ? formatDate(a.published_at) : '—'}
                  </td>
                  <td className="py-3 pr-3 text-neutral-400">{a.is_featured ? 'Sim' : '—'}</td>
                  <td className="py-3 pr-3 text-neutral-400">{a.reading_minutes || 1} min</td>
                  <td className="whitespace-nowrap py-3 pr-4 text-right">
                    <button
                      onClick={() => abrirEdicao(a)}
                      className="mr-3 text-xs text-[#D4AF37] hover:text-[#e6c352]"
                    >
                      Editar
                    </button>
                    <button onClick={() => pedirExclusao(a)} className="text-xs text-red-400 hover:text-red-300">
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-neutral-500">
                    {lista.length === 0
                      ? 'Nenhum artigo cadastrado.'
                      : 'Nenhum artigo encontrado com os filtros aplicados.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {editing !== undefined && (
        <Modal title={editing ? 'Editar artigo' : 'Novo artigo'} onClose={() => setEditing(undefined)} wide>
          <ArticleForm
            initial={editing}
            onCancel={() => setEditing(undefined)}
            onSave={() => {
              setEditing(undefined);
              flash('Artigo salvo com sucesso!');
              reload();
            }}
          />
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="Excluir artigo"
          message={
            <>
              Tem certeza que deseja excluir o artigo{' '}
              <strong className="text-white">{deleting.title}</strong>?
            </>
          }
          detail="Esta ação não pode ser desfeita. Os blocos de conteúdo, a capa, as imagens e os vídeos do artigo também são removidos."
          confirmLabel="Excluir artigo"
          busyLabel="Excluindo..."
          busy={deleteBusy}
          error={deleteErr}
          onCancel={cancelarExclusao}
          onConfirm={confirmarExclusao}
        />
      )}
    </section>
  );
}