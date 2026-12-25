import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Play } from 'lucide-react';
import { useAsync } from '../../lib/hooks';
import {
  fetchProducts, fetchCategories, fetchStores, fetchSegments, fetchAttributes, fetchMarkets,
  createAttribute, createProduct, updateProduct, deleteProduct,
  uploadProductImage, deleteProductImage,
  uploadProductVideo, deleteProductVideo, orderProductMedia,
  fetchSpecTemplates, createSpecTemplate,
  productToPayload, productImage,
} from '../../lib/store';
import { flagOf } from '../../lib/market';
import {
  inputCls, labelCls, btnGold, btnGhost, btnDanger, btnSection,
  Modal, SectionHeader, FormSection, ErrorBox,
} from './ui';
import { PromptDialog } from './dialogs';
import {
  moveItem, useRowOrder, useGridNavigation, DragHandle, OrderArrows,
} from './sortable';

const MAX_IMAGE_MB = 5;
const MAX_IMAGES = 8;
const MAX_VIDEO_MB = 50;
const MAX_VIDEOS = 2;
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'];

/* Status pill — same visual pattern used by Gifts and Affiliate Stores. */
const STATUS_COLORS = {
  Ativo: 'border-green-800 bg-green-950/40 text-green-300',
  Inativo: 'border-neutral-700 bg-neutral-900 text-neutral-400',
};

/* -------------------- store detection from the link -------------------- */

function hostOf(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';
  try {
    const withProtocol = raw.includes('://') ? raw : `https://${raw}`;
    return (new URL(withProtocol).hostname || '').replace(/^www\./, '');
  } catch {
    return '';
  }
}

function storeDomains(store) {
  const list = store?.domains || store?.dominios || [];
  return (Array.isArray(list) ? list : [])
    .map((entry) => (typeof entry === 'string' ? entry : entry?.domain || entry?.dominio || ''))
    .map((domain) => String(domain).toLowerCase().replace(/^www\./, ''))
    .filter(Boolean);
}

/*
 * Same rule as the backend (store.services.resolve_store): first the domain
 * registered on the store, then the regex (url_pattern) and finally the
 * official website.
 */
function detectStore(url, stores) {
  const raw = String(url || '').trim();
  if (!raw) return null;
  const host = hostOf(raw);

  if (host) {
    for (const store of stores || []) {
      for (const domain of storeDomains(store)) {
        if (host === domain || host.endsWith(`.${domain}`)) return store;
      }
    }
  }

  for (const store of stores || []) {
    if (!store?.url_pattern) continue;
    try {
      if (new RegExp(store.url_pattern).test(raw)) return store;
    } catch {
      /* invalid regex in the store record — ignore it */
    }
  }

  if (host) {
    for (const store of stores || []) {
      const site = hostOf(store?.website_url || store?.site || '');
      if (site && site === host) return store;
    }
  }

  return null;
}

/* ------------------------------ media helpers ------------------------------ */

/*
 * Builds a cover (JPEG) from the first frame of the video, in the browser.
 * If the browser cannot decode the file, returns null — the video is uploaded
 * anyway and the site uses the video frame itself as thumbnail.
 */
function generateVideoPoster(file) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(value);
    };

    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    video.onloadeddata = () => {
      try {
        video.currentTime = Math.min(0.2, (video.duration || 1) / 2);
      } catch {
        finish(null);
      }
    };

    video.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 360;
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              finish(null);
              return;
            }
            finish(new File([blob], 'poster.jpg', { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.8
        );
      } catch {
        finish(null);
      }
    };

    video.onerror = () => finish(null);
    video.src = url;
    /* Safety net: a file that does not decode must not block the upload. */
    window.setTimeout(() => finish(null), 5000);
  });
}

function mediaKey(media) {
  return media.saved ? `${media.kind}-${media.id}` : media.key;
}

/* ------------------------------ form ------------------------------ */

function ProductForm({ initial, categories, stores, segments, markets, onCancel, onSave }) {
  const [form, setForm] = useState(() => ({
    name: initial?.nome || '',
    slug: initial?.slug || '',
    brand: initial?.marca || '',
    category: '',
    summary: initial?.resumo || '',
    editorial_notes: initial?.consideracoes || '',
    keywords: initial?.keywords || '',
    reference_price: initial?.preco_valor || '',
    is_active: initial?.is_active !== false,
    markets: (initial?.mercados || []).map((m) => (typeof m === 'string' ? m : m.code)),
    /* Characteristics in Key/Value form. `chave` accepts free text; `attribute`
       is the catalog id when the key came from a suggestion. The value may be
       empty: the characteristic is registered even without a value. */
    specifications: (initial?.specs || []).map((s) => ({
      attribute: s.attribute || '',
      chave: s.nome || s.chave || '',
      valor: s.valor || '',
    })),
    affiliate_links: (initial?.links || []).map((l) => ({
      store: l.loja_slug || '',
      country: l.pais || '',
      url: l.url || '',
      price_text: l.preco || '',
      is_active: true,
    })),
  }));

  const [attributes, setAttributes] = useState([]);
  const [attrLoading, setAttrLoading] = useState(false);
  const [attrReload, setAttrReload] = useState(0);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  /* Specification combos for the chosen category */
  const [templates, setTemplates] = useState([]);
  const [templatesReload, setTemplatesReload] = useState(0);
  const [comboSelect, setComboSelect] = useState('');
  const [comboDialog, setComboDialog] = useState(false);
  const [comboBusy, setComboBusy] = useState(false);
  const [comboError, setComboError] = useState(null);
  /* Success/failure message for the combo save (outside the dialog). */
  const [comboStatus, setComboStatus] = useState(null); // { tone: 'ok' | 'err', text }

  /*
   * Product media in a SINGLE ordered list: images and videos mixed together,
   * in the order they appear on the site. Each item is one of:
   *   { kind: 'image', saved: true,  id, url, alt_text }
   *   { kind: 'image', saved: false, key, file, preview, alt_text }
   *   { kind: 'video', saved: true,  id, url, poster_url, alt_text }
   *   { kind: 'video', saved: false, key, file, preview, poster }
   */
  const [media, setMedia] = useState(() => {
    const list = [];
    (initial?.image_items || []).forEach((image) => {
      list.push({
        kind: 'image',
        saved: true,
        id: image.id,
        url: image.url,
        alt_text: image.alt_text || '',
        position: image.position ?? 0,
      });
    });
    (initial?.videos || []).forEach((video) => {
      list.push({
        kind: 'video',
        saved: true,
        id: video.id,
        url: video.url,
        poster_url: video.poster_url || '',
        alt_text: video.alt_text || '',
        position: video.position ?? 0,
      });
    });
    list.sort((a, b) => a.position - b.position || a.id - b.id);
    return list;
  });
  const [mediaBusy, setMediaBusy] = useState(false);
  /* Drag of the frames (images and videos together). */
  const [draggingMedia, setDraggingMedia] = useState(-1);
  const [dropTarget, setDropTarget] = useState(-1);

  const imagesRef = useRef(null);
  const videosRef = useRef(null);
  const previewsRef = useRef([]);

  /* Key/Value grid: keyboard arrows move across rows and columns. */
  const specsListRef = useRef(null);
  const grid = useGridNavigation(specsListRef);

  useEffect(
    () => () => previewsRef.current.forEach((url) => URL.revokeObjectURL(url)),
    []
  );

  const imageCount = media.filter((m) => m.kind === 'image').length;
  const videoCount = media.filter((m) => m.kind === 'video').length;
  const mediaCount = media.length;

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const addLink = () => {
    if (form.affiliate_links.length >= 10) return;
    setForm((current) => ({
      ...current,
      affiliate_links: [
        ...current.affiliate_links,
        { store: '', country: '', url: '', price_text: '', is_active: true },
      ],
    }));
  };

  /* When the URL is pasted/changed, the store is detected automatically from
     the domain or the regex registered on the store (same rule as backend). */
  const setLink = (index, key, value) =>
    setForm((current) => ({
      ...current,
      affiliate_links: current.affiliate_links.map((link, idx) => {
        if (idx !== index) return link;
        const updated = { ...link, [key]: value };
        if (key === 'url') {
          const found = detectStore(value, stores);
          if (found) updated.store = found.slug || found.id || '';
        }
        return updated;
      }),
    }));

  const removeLink = (index) =>
    setForm((current) => ({
      ...current,
      affiliate_links: current.affiliate_links.filter((_, idx) => idx !== index),
    }));

  /* ad locality */
  const toggleMarket = (code) =>
    setForm((current) => ({
      ...current,
      markets: current.markets.includes(code)
        ? current.markets.filter((item) => item !== code)
        : [...current.markets, code],
    }));

  // The read serializer returns the category NAME, not the slug.
  useEffect(() => {
    if (!initial || form.category || !categories.length) return;
    const match =
      categories.find((c) => c.nome === initial.categoria && c.parent === initial.segmento) ||
      categories.find((c) => c.nome === initial.categoria);
    if (match) setForm((current) => ({ ...current, category: match.slug }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories]);

  // Key catalog (attributes) for the chosen category
  useEffect(() => {
    if (!form.category) {
      setAttributes([]);
      return undefined;
    }
    let alive = true;
    setAttrLoading(true);
    fetchAttributes({ categoria: form.category })
      .then((list) => {
        if (!alive) return;
        const rows = list || [];
        setAttributes(rows);
        // Reuse the keys that came with the product to recognise the attribute
        setForm((current) => ({
          ...current,
          specifications: current.specifications.map((spec) => {
            if (spec.attribute) return spec;
            const found = rows.find(
              (a) => a.name.toLowerCase() === String(spec.chave || '').trim().toLowerCase()
            );
            return found ? { ...spec, attribute: found.id, chave: found.name } : spec;
          }),
        }));
      })
      .catch(() => alive && setAttributes([]))
      .finally(() => alive && setAttrLoading(false));
    return () => {
      alive = false;
    };
  }, [form.category, attrReload]);

  // Combos (templates) for the chosen category
  useEffect(() => {
    if (!form.category) {
      setTemplates([]);
      return undefined;
    }
    let alive = true;
    fetchSpecTemplates({ categoria: form.category })
      .then((list) => alive && setTemplates(list || []))
      .catch(() => alive && setTemplates([]));
    return () => {
      alive = false;
    };
  }, [form.category, templatesReload]);

  /* ------------------------- characteristics (key/value) ------------------------- */

  const addSpec = () =>
    setForm((current) => ({
      ...current,
      specifications: [...current.specifications, { attribute: '', chave: '', valor: '' }],
    }));

  const removeSpec = (index) =>
    setForm((current) => ({
      ...current,
      specifications: current.specifications.filter((_, idx) => idx !== index),
    }));

  const setSpecValue = (index, value) =>
    setForm((current) => ({
      ...current,
      specifications: current.specifications.map((spec, idx) =>
        idx === index ? { ...spec, valor: value } : spec
      ),
    }));

  /* Free-text key: when the text matches a catalog key, the attribute is
     linked (gains unit and type); otherwise it stays free text. */
  const setSpecKey = (index, value) =>
    setForm((current) => ({
      ...current,
      specifications: current.specifications.map((spec, idx) => {
        if (idx !== index) return spec;
        const cleaned = value.trim().toLowerCase();
        const match = cleaned
          ? attributes.find((a) => a.name.toLowerCase() === cleaned)
          : null;
        return { ...spec, chave: value, attribute: match ? match.id : '' };
      }),
    }));

  /* Reordering of the characteristics: drag by the handle or ↑/↓ arrows. */
  const moveSpec = (from, to) =>
    setForm((current) => ({ ...current, specifications: moveItem(current.specifications, from, to) }));

  const order = useRowOrder({ total: form.specifications.length, onMove: moveSpec });

  async function saveKeyToCatalog(index) {
    const row = form.specifications[index];
    const name = String(row?.chave || '').trim();
    if (!name || !form.category) return;
    setError(null);
    try {
      const created = await createAttribute({
        name,
        category: form.category,
        unit: '',
        value_type: 'text',
      });
      setAttrReload((value) => value + 1);
      if (created?.id) {
        setForm((current) => ({
          ...current,
          specifications: current.specifications.map((spec, idx) =>
            idx === index ? { ...spec, attribute: created.id, chave: created.name } : spec
          ),
        }));
      }
    } catch (err) {
      setError(err);
    }
  }

  function applyCombo(id) {
    const template = templates.find((t) => String(t.id) === String(id));
    setComboSelect('');
    if (!template) return;
    setForm((current) => {
      const base = current.specifications.filter(
        (spec) => String(spec.chave || '').trim() !== '' || String(spec.valor || '').trim() !== ''
      );
      const existing = new Set(
        base.map((spec) => String(spec.chave || '').trim().toLowerCase()).filter(Boolean)
      );
      const additions = (template.items || [])
        .map((item) => ({
          attribute: item.attribute || '',
          chave: item.nome || item.key || '',
          valor: item.default_value || '',
        }))
        .filter((item) => item.chave && !existing.has(item.chave.trim().toLowerCase()));
      return { ...current, specifications: [...base, ...additions] };
    });
  }

  async function saveCombo(name) {
    const rows = form.specifications.filter((spec) => String(spec.chave || '').trim());
    if (!rows.length) {
      setComboError('Adicione ao menos uma característica antes de salvar o combo.');
      return;
    }
    setComboBusy(true);
    setComboError(null);
    try {
      const created = await createSpecTemplate({
        name: name.trim(),
        category: form.category,
        items: rows.map((spec, index) => ({
          attribute: spec.attribute || null,
          key: String(spec.chave).trim(),
          default_value: String(spec.valor || '').trim(),
          position: index,
        })),
      });
      setComboDialog(false);
      setTemplatesReload((value) => value + 1);
      setComboStatus({
        tone: 'ok',
        text: `Combo "${created?.name || name.trim()}" gravado com sucesso. Ele já pode ser aplicado nos próximos produtos desta categoria.`,
      });
      window.setTimeout(() => setComboStatus(null), 6000);
    } catch (err) {
      setComboError(err);
      setComboStatus({
        tone: 'err',
        text: `Falha ao gravar o combo: ${err?.message || 'erro inesperado.'}`,
      });
    } finally {
      setComboBusy(false);
    }
  }

  /* ------------------------------ media ------------------------------ */

  async function addImages(fileList) {
    setError(null);
    const files = Array.from(fileList || []);
    if (!files.length) return;

    if (imageCount + files.length > MAX_IMAGES) {
      setError(`Cada produto aceita até ${MAX_IMAGES} imagens.`);
      return;
    }

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        setError(`${file.name}: envie apenas arquivos de imagem.`);
        continue;
      }
      if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
        setError(`${file.name}: acima do limite de ${MAX_IMAGE_MB} MB.`);
        continue;
      }

      if (!initial) {
        const preview = URL.createObjectURL(file);
        previewsRef.current.push(preview);
        setMedia((list) => [
          ...list,
          {
            kind: 'image',
            saved: false,
            key: `i${Date.now()}${list.length}`,
            file,
            preview,
            alt_text: '',
          },
        ]);
        continue;
      }

      setMediaBusy(true);
      try {
        const created = await uploadProductImage(initial.id, file);
        setMedia((list) => [
          ...list,
          {
            kind: 'image',
            saved: true,
            id: created.id,
            url: created.url,
            alt_text: created.alt_text || '',
          },
        ]);
      } catch (err) {
        setError(err);
      } finally {
        setMediaBusy(false);
      }
    }
  }

  async function addVideos(fileList) {
    setError(null);
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const available = MAX_VIDEOS - videoCount;
    if (available <= 0) {
      setError(`Cada produto aceita até ${MAX_VIDEOS} vídeos.`);
      return;
    }
    if (files.length > available) {
      setError(`Cada produto aceita até ${MAX_VIDEOS} vídeos — os excedentes foram ignorados.`);
    }

    for (const file of files.slice(0, available)) {
      if (!VIDEO_TYPES.includes(file.type)) {
        setError(`${file.name}: envie vídeos MP4, WebM ou MOV.`);
        continue;
      }
      if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
        setError(`${file.name}: acima do limite de ${MAX_VIDEO_MB} MB.`);
        continue;
      }

      if (!initial) {
        const preview = URL.createObjectURL(file);
        previewsRef.current.push(preview);
        const poster = await generateVideoPoster(file);
        setMedia((list) => [
          ...list,
          {
            kind: 'video',
            saved: false,
            key: `v${Date.now()}${list.length}`,
            file,
            preview,
            poster,
            alt_text: '',
          },
        ]);
        continue;
      }

      setMediaBusy(true);
      try {
        const poster = await generateVideoPoster(file);
        const created = await uploadProductVideo(initial.id, file, { poster });
        setMedia((list) => [
          ...list,
          {
            kind: 'video',
            saved: true,
            id: created.id,
            url: created.url,
            poster_url: created.poster_url || '',
            alt_text: created.alt_text || '',
          },
        ]);
      } catch (err) {
        setError(err);
      } finally {
        setMediaBusy(false);
      }
    }
  }

  async function removeMedia(item) {
    setError(null);
    if (!item.saved) {
      setMedia((list) => list.filter((entry) => entry.key !== item.key));
      if (item.preview) URL.revokeObjectURL(item.preview);
      return;
    }
    setMediaBusy(true);
    try {
      if (item.kind === 'video') await deleteProductVideo(initial.id, item.id);
      else await deleteProductImage(initial.id, item.id);
      setMedia((list) =>
        list.filter((entry) => !(entry.saved && entry.kind === item.kind && entry.id === item.id))
      );
    } catch (err) {
      setError(err);
    } finally {
      setMediaBusy(false);
    }
  }

  /* Reorders the mixed list. On a saved product the order is persisted right
     away; on a new product it goes with the product save. */
  async function moveMedia(from, to) {
    if (from === to || from < 0 || to < 0 || from >= mediaCount || to >= mediaCount) return;
    const previous = media;
    const list = moveItem(media, from, to);
    setMedia(list);
    if (!initial) return;

    const saved = list.filter((entry) => entry.saved).map((entry) => ({ type: entry.kind, id: entry.id }));
    if (!saved.length) return;
    try {
      await orderProductMedia(initial.id, saved);
    } catch (err) {
      setMedia(previous);
      setError(err);
    }
  }

  function setCover(item, index) {
    if (item.kind !== 'image' || index === 0) return;
    moveMedia(index, 0);
  }

  /* categories grouped by segment */
  const rootSlugs = useMemo(() => new Set(segments.map((s) => s.slug)), [segments]);
  const grouped = useMemo(
    () => new Set(segments.flatMap((s) => categories.filter((c) => c.parent === s.slug).map((c) => c.slug))),
    [segments, categories]
  );
  const loose = categories.filter((c) => !rootSlugs.has(c.slug) && !grouped.has(c.slug));

  async function submit(event) {
    event.preventDefault();

    /* The "Salvar como combo" dialog opens inside this form. Nothing that
       happens in it may trigger the product save — that was what closed the
       modal and gave the impression of a page refresh. */
    if (comboDialog) return;
    if (event?.target?.closest?.('[data-prompt-dialog]')) return;

    setError(null);
    if (!form.name.trim()) {
      setError('Informe o nome do produto.');
      return;
    }
    if (!form.category) {
      setError('Selecione a categoria.');
      return;
    }
    setSaving(true);
    try {
      const payload = productToPayload(form, attributes);

      /* The backend identifies the store from the URL (registered domain or
         store regex). Sending the URL even without a chosen store means the
         link is no longer silently dropped and gets recognised and saved. */
      payload.affiliate_links = (form.affiliate_links || [])
        .filter((link) => String(link.url || '').trim())
        .map((link, index) => ({
          store: link.store || null,
          country: link.country || null,
          url: String(link.url).trim(),
          price_text: link.price_text || '',
          position: index,
          is_active: link.is_active !== false,
        }));

      const saved = initial
        ? await updateProduct(initial.id, payload)
        : await createProduct(payload);

      const finalId = initial?.id || saved?.id;

      /* Media: pending files are uploaded now, in list order; at the end the
         full order (images + videos) is persisted in a single call. */
      const finalOrder = [];
      let index = 0;

      for (const entry of media) {
        if (entry.saved) {
          finalOrder.push({ type: entry.kind, id: entry.id });
          index += 1;
          continue;
        }
        if (entry.kind === 'image') {
          const created = await uploadProductImage(finalId, entry.file, { position: index });
          finalOrder.push({ type: 'image', id: created.id });
        } else {
          const created = await uploadProductVideo(finalId, entry.file, {
            poster: entry.poster || null,
            position: index,
          });
          finalOrder.push({ type: 'video', id: created.id });
        }
        index += 1;
      }

      if (finalOrder.length > 1) {
        await orderProductMedia(finalId, finalOrder);
      }

      onSave();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  const specCount = form.specifications.length;

  return (
    <form onSubmit={submit} className="space-y-5">
      <ErrorBox error={error} />

      {/* 1. PRODUCT INFORMATION */}
      <FormSection
        title="Informações do produto"
        hint="Dados exibidos no catálogo e no topo da ficha técnica."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelCls}>Nome oficial *</label>
            <input
              className={inputCls}
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              required
            />
          </div>

          <div>
            <label className={labelCls}>Marca</label>
            <input
              className={inputCls}
              value={form.brand}
              onChange={(event) => set('brand', event.target.value)}
            />
          </div>

          <div>
            <label className={labelCls}>Slug (opcional)</label>
            <input
              className={inputCls}
              value={form.slug}
              onChange={(event) => set('slug', event.target.value)}
              placeholder="gerado automaticamente"
            />
          </div>

          <div>
            <label className={labelCls}>Categoria *</label>
            <select
              className={inputCls}
              value={form.category}
              onChange={(event) => set('category', event.target.value)}
            >
              <option value="">Selecione</option>
              {segments.map((segment) => {
                const children = categories.filter((c) => c.parent === segment.slug);
                if (!children.length) return null;
                return (
                  <optgroup key={segment.slug} label={segment.nome}>
                    {children.map((category) => (
                      <option key={category.slug} value={category.slug}>
                        {category.nome}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
              {loose.length > 0 && (
                <optgroup label="Outras">
                  {loose.map((category) => (
                    <option key={category.slug} value={category.slug}>
                      {category.nome}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label className={labelCls}>Preço de referência</label>
            <input
              className={inputCls}
              value={form.reference_price}
              onChange={(event) => set('reference_price', event.target.value)}
              placeholder="3499.00"
            />
          </div>

          <div>
            <label className={labelCls}>Palavras-chave (busca)</label>
            <input
              className={inputCls}
              value={form.keywords}
              onChange={(event) => set('keywords', event.target.value)}
            />
          </div>

          <div className="sm:col-span-2">
            <label className={labelCls}>Resumo</label>
            <input
              className={inputCls}
              value={form.summary}
              onChange={(event) => set('summary', event.target.value)}
            />
          </div>

          <div className="sm:col-span-2">
            <label className={labelCls}>Considerações editoriais</label>
            <textarea
              rows={3}
              className={inputCls}
              value={form.editorial_notes}
              onChange={(event) => set('editorial_notes', event.target.value)}
            />
          </div>
        </div>
      </FormSection>

      {/* 2. MARKETS */}
      <FormSection
        title="Mercados"
        count={form.markets.length ? `${form.markets.length} selecionado(s)` : 'todos'}
        hint="Países onde o anúncio é comercializado. Sem nenhum marcado, o anúncio aparece em todos os mercados."
      >
        <div className="flex flex-wrap gap-2">
          {(markets || []).map((market) => {
            const active = form.markets.includes(market.code);
            return (
              <button
                key={market.code}
                type="button"
                onClick={() => toggleMarket(market.code)}
                aria-pressed={active}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-[#D4AF37] bg-[#D4AF37] text-black'
                    : 'border-neutral-700 text-neutral-300 hover:border-[#D4AF37]/60 hover:text-[#D4AF37]'
                }`}
              >
                <span className="mr-1">{flagOf(market.code)}</span>
                {market.name}
              </button>
            );
          })}
          {(markets || []).length === 0 && (
            <p className="text-xs text-neutral-500">
              Nenhum mercado ativo cadastrado. Rode{' '}
              <code className="text-[#D4AF37]">python manage.py seed_markets</code> no backend.
            </p>
          )}
        </div>
      </FormSection>

      {/* 3. IMAGES AND VIDEOS */}
      <FormSection
        title={`Imagens (${imageCount}/${MAX_IMAGES})  /  Vídeos (${videoCount}/${MAX_VIDEOS})`}
        hint={`JPG, PNG, WebP ou GIF até ${MAX_IMAGE_MB} MB · vídeos MP4, WebM ou MOV até ${MAX_VIDEO_MB} MB. Clique e arraste um quadro para reordenar: a ordem vale para a galeria do site e a primeira imagem é a capa do catálogo.${
          !initial && mediaCount > 0 ? ' As mídias novas são enviadas quando o produto é salvo.' : ''
        }`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => imagesRef.current?.click()}
              disabled={mediaBusy || imageCount >= MAX_IMAGES}
              className={btnSection}
              title="Escolher arquivos de imagem para este produto"
            >
              {mediaBusy ? 'Enviando...' : '+ Adicionar imagens'}
            </button>
            <button
              type="button"
              onClick={() => videosRef.current?.click()}
              disabled={mediaBusy || videoCount >= MAX_VIDEOS}
              className={btnSection}
              title="Escolher arquivos de vídeo para este produto"
            >
              {mediaBusy ? 'Enviando...' : '+ Adicionar vídeos'}
            </button>
          </div>
        }
      >
        <input
          ref={imagesRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            addImages(event.target.files);
            event.target.value = '';
          }}
        />
        <input
          ref={videosRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/ogg"
          multiple
          className="hidden"
          onChange={(event) => {
            addVideos(event.target.files);
            event.target.value = '';
          }}
        />

        {mediaCount === 0 ? (
          <p className="text-xs text-neutral-500">Nenhuma imagem ou vídeo cadastrado.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {media.map((item, index) => {
              const isVideo = item.kind === 'video';
              const isCover = index === 0 && !isVideo;
              return (
                <figure
                  key={mediaKey(item)}
                  draggable
                  onDragStart={(event) => {
                    setDraggingMedia(index);
                    event.dataTransfer.effectAllowed = 'move';
                    try {
                      event.dataTransfer.setData('text/plain', String(index));
                    } catch {
                      /* browser without dataTransfer */
                    }
                  }}
                  onDragOver={(event) => {
                    if (draggingMedia === -1) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    if (dropTarget !== index) setDropTarget(index);
                  }}
                  onDrop={(event) => {
                    if (draggingMedia === -1) return;
                    event.preventDefault();
                    const from = draggingMedia;
                    setDraggingMedia(-1);
                    setDropTarget(-1);
                    if (from !== index) moveMedia(from, index);
                  }}
                  onDragEnd={() => {
                    setDraggingMedia(-1);
                    setDropTarget(-1);
                  }}
                  title="Clique e arraste para reordenar"
                  className={`group relative h-24 w-24 shrink-0 cursor-grab overflow-hidden rounded-lg border bg-neutral-950 transition active:cursor-grabbing ${
                    item.saved ? 'border-neutral-800' : 'border-dashed border-[#D4AF37]/50'
                  } ${draggingMedia === index ? 'opacity-40' : ''} ${
                    draggingMedia !== -1 && dropTarget === index && draggingMedia !== index
                      ? 'ring-2 ring-[#D4AF37]'
                      : ''
                  }`}
                >
                  {isVideo ? (
                    <video
                      src={`${item.saved ? item.url : item.preview}#t=0.1`}
                      poster={item.saved ? item.poster_url || undefined : undefined}
                      muted
                      playsInline
                      preload="metadata"
                      draggable={false}
                      className="pointer-events-none h-full w-full object-cover"
                    />
                  ) : (
                    <img
                      src={item.saved ? item.url : item.preview}
                      alt={item.alt_text || ''}
                      draggable={false}
                      className="pointer-events-none h-full w-full object-cover"
                    />
                  )}

                  {/* Badge: cover (first image) or video */}
                  {isVideo ? (
                    <span className="absolute left-1 top-1 inline-flex items-center gap-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-[#D4AF37]">
                      <Play className="h-2.5 w-2.5" strokeWidth={2.4} />
                      vídeo
                    </span>
                  ) : (
                    <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-[#D4AF37]">
                      {isCover ? 'capa' : index + 1}
                    </span>
                  )}

                  {!item.saved && (
                    <span className="absolute right-1 top-1 rounded bg-black/70 px-1 text-[10px] text-[#D4AF37]">
                      nova
                    </span>
                  )}

                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-black/70 p-1 opacity-0 transition group-hover:opacity-100">
                    {!isVideo && index > 0 && (
                      <button
                        type="button"
                        onClick={() => setCover(item, index)}
                        title="Usar como capa"
                        className="text-[10px] font-semibold text-[#D4AF37]"
                      >
                        capa
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeMedia(item)}
                      title="Remover mídia"
                      className="ml-auto text-[10px] font-semibold text-red-300"
                    >
                      ✕
                    </button>
                  </div>
                </figure>
              );
            })}
          </div>
        )}

        {videoCount > 0 && (
          <p className="mt-2 text-[11px] text-neutral-600">
            Vídeo em reprodução silenciosa no site. A capa do catálogo continua sendo a primeira
            imagem.
          </p>
        )}
      </FormSection>

      {/* 4. TECHNICAL SPECIFICATIONS */}
      <FormSection
        title="Especificações técnicas"
        count={`${specCount} característica(s)`}
        hint="Chave / valor. O valor é opcional: a característica pode ser registrada agora e completada depois. Setas ↑/↓ mudam de linha e ←/→ alternam entre Chave e Valor (com o cursor no início/fim do texto)."
        action={
          <button type="button" onClick={addSpec} className={btnSection}>
            + Adicionar característica
          </button>
        }
      >
        {/* Combos */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <select
            value={comboSelect}
            onChange={(event) => {
              setComboSelect(event.target.value);
              if (event.target.value) applyCombo(event.target.value);
            }}
            disabled={!form.category || templates.length === 0}
            className={`${inputCls} max-w-xs disabled:opacity-50`}
            title="Aplicar um combo de especificações"
          >
            <option value="">
              {!form.category
                ? 'Escolha a categoria para ver os combos'
                : templates.length
                ? 'Aplicar combo de especificações...'
                : 'Nenhum combo nesta categoria'}
            </option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name} ({template.items?.length || 0})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setComboError(null);
              setComboDialog(true);
            }}
            disabled={!form.category}
            className={`${btnGhost} disabled:opacity-40`}
            title="Salvar as características atuais como um combo desta categoria"
          >
            Salvar como combo
          </button>

          {comboStatus && (
            <span
              role="status"
              className={
                comboStatus.tone === 'ok'
                  ? 'text-[11px] text-green-400'
                  : 'text-[11px] text-red-400'
              }
            >
              {comboStatus.text}
            </span>
          )}
        </div>

        {form.category && (
          <p className="mb-2 text-xs text-neutral-500">
            {attrLoading
              ? 'Carregando chaves sugeridas da categoria...'
              : attributes.length === 0
              ? 'Nenhuma chave no catálogo desta categoria — digite livremente no campo Chave.'
              : `${attributes.length} chave(s) sugerida(s). Digite livre ou escolha uma da lista.`}
          </p>
        )}

        <div ref={specsListRef} onKeyDown={grid.onKeyDown} className="space-y-1">
          {form.specifications.map((spec, index) => {
            const attribute = attributes.find((a) => a.id === spec.attribute);
            const missingValue = String(spec.chave || '').trim() && !String(spec.valor || '').trim();
            return (
              <div key={index} {...order.rowProps(index)} className={order.rowClass(index)}>
                <div className="flex items-start gap-1.5">
                  {/* Drag handle: repositions the row with the mouse. */}
                  <DragHandle order={order} index={index} />

                  <input
                    className={inputCls}
                    list={`spec-keys-${index}`}
                    value={spec.chave}
                    onChange={(event) => setSpecKey(index, event.target.value)}
                    placeholder="Chave (ex.: Volume)"
                    data-cell={`${index}:0`}
                    data-total={specCount}
                    data-columns={2}
                  />
                  <datalist id={`spec-keys-${index}`}>
                    {attributes.map((a) => (
                      <option key={a.id} value={a.name} />
                    ))}
                  </datalist>

                  <input
                    className={inputCls}
                    value={spec.valor}
                    onChange={(event) => setSpecValue(index, event.target.value)}
                    placeholder="Valor (opcional)"
                    data-cell={`${index}:1`}
                    data-total={specCount}
                    data-columns={2}
                  />

                  {/* ↑/↓ arrows only on the selected row. */}
                  <OrderArrows order={order} index={index} total={specCount} />

                  <button
                    type="button"
                    onClick={() => saveKeyToCatalog(index)}
                    disabled={!String(spec.chave || '').trim() || Boolean(spec.attribute) || !form.category}
                    title="Salvar esta chave no catálogo da categoria"
                    className="shrink-0 rounded-lg border border-neutral-700 px-2 text-xs text-neutral-400 hover:border-[#D4AF37]/60 hover:text-[#D4AF37] disabled:opacity-30"
                  >
                    + catálogo
                  </button>

                  <button type="button" onClick={() => removeSpec(index)} className={btnDanger}>
                    ✕
                  </button>
                </div>
                {attribute?.unit && (
                  <p className="text-[11px] text-neutral-600">
                    Chave do catálogo — unidade: {attribute.unit}
                  </p>
                )}
                {missingValue && (
                  <p className="text-[11px] text-yellow-500/80">
                    Sem valor — a característica será salva com valor nulo.
                  </p>
                )}
              </div>
            );
          })}
          {specCount === 0 && (
            <p className="text-xs text-neutral-500">
              Nenhuma característica. Use "+ Adicionar característica" ou aplique um combo.
            </p>
          )}
        </div>

        <p className="mt-2 text-[11px] text-neutral-600">
          Para reordenar, arraste pelo punho (⋮⋮) ou use as setas ↑/↓ da linha selecionada — a ordem
          vale para a ficha do produto.
        </p>
      </FormSection>

      {/* 5. AFFILIATE LINKS */}
      <FormSection
        title="Links de afiliado"
        count={`${form.affiliate_links.length}/10`}
        hint="Cole a URL da oferta: a loja é reconhecida pelo domínio/regex cadastrado. Se não reconhecer, escolha a loja manualmente."
        action={
          <button type="button" onClick={addLink} className={btnSection}>
            + Adicionar link
          </button>
        }
      >
        <div className="space-y-2">
          {form.affiliate_links.map((link, index) => {
            const withoutStore = String(link.url || '').trim() && !link.store;
            return (
              <div key={index} className="space-y-1">
                <div className="grid gap-2 sm:grid-cols-[1fr_auto_2fr_1fr_auto]">
                  <select
                    className={inputCls}
                    value={link.store}
                    onChange={(event) => setLink(index, 'store', event.target.value)}
                  >
                    <option value="">Loja</option>
                    {stores.map((store) => (
                      <option key={store.id || store.slug} value={store.slug}>
                        {store.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className={inputCls}
                    value={link.country}
                    onChange={(event) => setLink(index, 'country', event.target.value)}
                    title="País desta oferta"
                  >
                    <option value="">Todos os países</option>
                    {(markets || []).map((market) => (
                      <option key={market.code} value={market.code}>
                        {market.name}
                      </option>
                    ))}
                  </select>
                  <input
                    className={inputCls}
                    value={link.url}
                    onChange={(event) => setLink(index, 'url', event.target.value)}
                    placeholder="https://..."
                  />
                  <input
                    className={inputCls}
                    value={link.price_text}
                    onChange={(event) => setLink(index, 'price_text', event.target.value)}
                    placeholder="R$ 3.499"
                  />
                  <button type="button" onClick={() => removeLink(index)} className={btnDanger}>
                    ✕
                  </button>
                </div>
                {withoutStore && (
                  <p className="text-[11px] text-yellow-400">
                    Loja não identificada pela URL: ao salvar, o backend tenta reconhecê-la pelo
                    domínio/regex cadastrado na loja. Se não reconhecer, escolha a loja acima ou
                    cadastre o domínio na loja.
                  </p>
                )}
              </div>
            );
          })}
          {form.affiliate_links.length === 0 && (
            <p className="text-xs text-neutral-500">
              Nenhum link cadastrado. Use "+ Adicionar link".
            </p>
          )}
        </div>
      </FormSection>

      {/* 6. PUBLISHING */}
      <FormSection title="Publicação" hint="Controla se o produto aparece no site.">
        <label className="flex items-center gap-2 text-sm text-neutral-300">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(event) => set('is_active', event.target.checked)}
            className="h-4 w-4 accent-[#D4AF37]"
          />
          Ativo (visível no site)
        </label>
      </FormSection>

      <div className="flex gap-3 pt-1">
        <button type="submit" disabled={saving || mediaBusy} className={btnGold}>
          {saving ? 'Salvando...' : initial ? 'Salvar alterações' : 'Criar produto'}
        </button>
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancelar
        </button>
      </div>

      {/* SAVE AS COMBO */}
      {comboDialog && (
        <PromptDialog
          title="Salvar combo de especificações"
          message="O combo fica disponível para aplicar nos próximos produtos desta categoria."
          detail={
            form.category
              ? `${form.specifications.filter((spec) => String(spec.chave || '').trim()).length} característica(s) serão salvas.`
              : undefined
          }
          label="Nome do combo"
          placeholder="Ex.: Geladeira padrão"
          confirmLabel="Salvar combo"
          busyLabel="Salvando..."
          busy={comboBusy}
          error={comboError}
          validate={(value) => (String(value || '').trim() ? null : 'Informe um nome para o combo.')}
          onCancel={() => {
            if (comboBusy) return;
            setComboDialog(false);
            setComboError(null);
          }}
          onConfirm={(value) => saveCombo(value)}
        />
      )}
    </form>
  );
}

/* --------------------------- delete confirmation --------------------------- */

function ConfirmDelete({ product, busy, error, onCancel, onConfirm }) {
  return (
    <Modal title="Excluir produto" onClose={busy ? () => {} : onCancel}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-red-900/60 bg-red-950/30 p-4">
          <AlertTriangle className="h-4 w-4" strokeWidth={1.9} />
          <div className="min-w-0">
            <p className="text-sm text-neutral-200">
              Tem certeza que deseja excluir{' '}
              <strong className="text-white">{product.nome}</strong>?
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Esta ação não pode ser desfeita. As especificações, as mídias e os links de afiliado
              do produto também serão removidos.
            </p>
          </div>
        </div>

        <ErrorBox error={error} />

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onCancel} disabled={busy} className={btnGhost}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-60"
          >
            {busy ? 'Excluindo...' : 'Excluir produto'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* -------------------------------- listing -------------------------------- */

const STATUS_OPTIONS = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'inativo', label: 'Inativo' },
  { value: 'todos', label: 'Ambos' },
];

export default function ProductsSection() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [marketFilter, setMarketFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [editing, setEditing] = useState(undefined); // undefined | null | product
  const [deleting, setDeleting] = useState(null); // product waiting for confirmation
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);

  const { data: productsData, loading, error: loadError, reload } = useAsync(
    () => fetchProducts({ incluir_inativos: 1 }),
    []
  );
  const { data: catsData } = useAsync(() => fetchCategories(), []);
  const { data: storesData } = useAsync(() => fetchStores(), []);
  const { data: segData } = useAsync(() => fetchSegments(), []);
  const { data: marketsData } = useAsync(() => fetchMarkets(), []);

  const products = productsData || [];
  const categories = catsData || [];
  const stores = storesData || [];
  const segments = segData || [];
  const markets = marketsData || [];

  const categoryOptions = useMemo(() => {
    const groups = new Set(categories.map((c) => c.parent).filter(Boolean));
    const map = new Map();

    categories.forEach((category) => {
      const isGroup = category.kind ? category.kind === 'grupo' : groups.has(category.slug);
      if (!isGroup) map.set(category.slug, category.nome);
    });

    products.forEach((product) => {
      if (!product.categoria_slug || map.has(product.categoria_slug)) return;
      map.set(product.categoria_slug, product.categoria || product.categoria_slug);
    });

    return [...map.entries()]
      .map(([slug, nome]) => ({ slug, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [categories, products]);

  const categoryName = useMemo(
    () => categoryOptions.find((option) => option.slug === categoryFilter)?.nome || '',
    [categoryOptions, categoryFilter]
  );

  const filtered = useMemo(() => {
    let list = products;

    if (categoryFilter) {
      list = list.filter((product) =>
        product.categoria_slug
          ? product.categoria_slug === categoryFilter
          : product.categoria === categoryName
      );
    }

    if (statusFilter === 'ativo') list = list.filter((product) => product.is_active !== false);
    if (statusFilter === 'inativo') list = list.filter((product) => product.is_active === false);

    const term = search.trim().toLowerCase();
    if (term) {
      list = list.filter((product) =>
        [product.nome, product.marca, product.categoria, product.segmento]
          .join(' ')
          .toLowerCase()
          .includes(term)
      );
    }

    return list;
  }, [products, search, categoryFilter, statusFilter, categoryName]);

  const visible = useMemo(() => {
    if (!marketFilter) return filtered;
    return filtered.filter((product) =>
      (product.mercados || []).some((m) => (typeof m === 'string' ? m : m.code) === marketFilter)
    );
  }, [filtered, marketFilter]);

  const hasFilter =
    Boolean(categoryFilter) ||
    Boolean(marketFilter) ||
    statusFilter !== 'todos' ||
    Boolean(search.trim());

  function clearFilters() {
    setSearch('');
    setCategoryFilter('');
    setMarketFilter('');
    setStatusFilter('todos');
  }

  function flash(text) {
    setMessage(text);
    setTimeout(() => setMessage(''), 3000);
  }

  function requestDelete(product) {
    setError(null);
    setDeleteError(null);
    setDeleting(product);
  }

  function cancelDelete() {
    if (deleteBusy) return;
    setDeleting(null);
    setDeleteError(null);
  }

  async function confirmDelete() {
    if (!deleting || deleteBusy) return;
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      await deleteProduct(deleting.id);
      setDeleting(null);
      flash('Produto excluído.');
      reload();
    } catch (err) {
      setDeleteError(err);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <section>
      <SectionHeader
        title="Produtos"
        subtitle={
          hasFilter
            ? `${visible.length} de ${products.length} produto(s)`
            : `${products.length} cadastrado(s)`
        }
        action={
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar produto..."
              className="w-44 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <button onClick={() => setEditing(null)} className={btnGold}>
              + Novo produto
            </button>
          </div>
        }
      />

      {/* FILTERS */}
      <div className="mt-4 flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <label htmlFor="filter-category" className="shrink-0 text-xs text-neutral-400">
              Categoria
            </label>
            <select
              id="filter-category"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              className="w-56 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="">Todas as categorias</option>
              {categoryOptions.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-country" className="shrink-0 text-xs text-neutral-400">
              País
            </label>
            <select
              id="filter-country"
              value={marketFilter}
              onChange={(event) => setMarketFilter(event.target.value)}
              className="w-44 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="">Todos os países</option>
              {markets.map((market) => (
                <option key={market.code} value={market.code}>
                  {market.name}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="flex items-center gap-3">
            <legend className="sr-only">Status</legend>
            Status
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
                  name="filter-status"
                  value={option.value}
                  checked={statusFilter === option.value}
                  onChange={() => setStatusFilter(option.value)}
                  className="h-3.5 w-3.5 accent-[#D4AF37]"
                />
                {option.label}
              </label>
            ))}
          </fieldset>
        </div>

        {hasFilter && (
          <button
            type="button"
            onClick={clearFilters}
            className="shrink-0 text-xs text-neutral-400 underline underline-offset-4 transition hover:text-[#D4AF37]"
          >
            Limpar filtros
          </button>
        )}
      </div>

      {message && <p className="mb-3 mt-3 text-xs text-green-400">{message}</p>}
      <ErrorBox error={error || loadError} />

      {loading ? (
        <p className="mt-3 text-sm text-neutral-500">Carregando produtos...</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-4 pr-3">Produto</th>
                <th className="py-2 pr-3">Marca</th>
                <th className="py-2 pr-3">Segmento</th>
                <th className="py-2 pr-3">Mídias</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((product) => {
                const thumbnail = productImage(product);
                const status = product.is_active === false ? 'Inativo' : 'Ativo';
                const imageTotal = (product.images || []).length;
                const videoTotal = (product.videos || []).length;
                return (
                  <tr key={product.id} className="border-b border-neutral-900 hover:bg-neutral-900/40">
                    <td className="py-3 pl-4 pr-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950 text-[10px] text-neutral-600">
                          {thumbnail ? (
                            <img src={thumbnail} alt={product.nome} className="h-full w-full object-cover" />
                          ) : (
                            'IMG'
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-neutral-100">{product.nome}</p>
                          <p className="text-xs text-neutral-500">{product.categoria}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-neutral-300">{product.marca || '—'}</td>
                    <td className="py-3 pr-3 text-neutral-300">
                      {segments.find((s) => s.slug === product.segmento)?.nome ||
                        product.segmento ||
                        '—'}
                    </td>
                    <td className="py-3 pr-3 text-neutral-400">
                      {imageTotal} img{videoTotal ? ` · ${videoTotal} vídeo(s)` : ''}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[11px] ${
                          STATUS_COLORS[status] || STATUS_COLORS.Inativo
                        }`}
                      >
                        {status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right">
                      <button
                        onClick={() => setEditing(product)}
                        className="mr-3 text-xs text-[#D4AF37] hover:text-[#e6c352]"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => requestDelete(product)}
                        className="text-xs text-red-400 hover:text-red-300"
                      >
                        Excluir
                      </button>
                    </td>
                  </tr>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-neutral-500">
                    {products.length === 0
                      ? 'Nenhum produto cadastrado.'
                      : 'Nenhum produto encontrado com os filtros aplicados.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {editing !== undefined && (
        <Modal
          title={editing ? 'Editar produto' : 'Novo produto'}
          onClose={() => setEditing(undefined)}
          wide
        >
          <ProductForm
            initial={editing}
            categories={categories}
            stores={stores}
            segments={segments}
            markets={markets}
            onCancel={() => setEditing(undefined)}
            onSave={() => {
              setEditing(undefined);
              flash('Produto salvo com sucesso!');
              reload();
            }}
          />
        </Modal>
      )}

      {deleting && (
        <ConfirmDelete
          product={deleting}
          busy={deleteBusy}
          error={deleteError}
          onCancel={cancelDelete}
          onConfirm={confirmDelete}
        />
      )}
    </section>
  );
}