import { request, mediaUrl, getToken, setToken, clearToken } from './api';
import { FALLBACK_MARKETS } from './market';

/* --------------------------- Segments and categories --------------------------- */

export const fetchSegments = () => request('/segments/');

export const fetchCategories = (params) => request('/categories/', { params });
export const createCategory = (data) => request('/categories/', { method: 'POST', body: data });
export const updateCategory = (slug, data) => request(`/categories/${slug}/`, { method: 'PATCH', body: data });
export const deleteCategory = (slug) => request(`/categories/${slug}/`, { method: 'DELETE' });

/* ---------------------------------- Products ---------------------------------- */

export const fetchProducts = (params) => request('/products/', { params });
export const fetchProduct = (id) => request(`/products/${id}/`);
export const createProduct = (data) => request('/products/', { method: 'POST', body: data });
export const updateProduct = (id, data) => request(`/products/${id}/`, { method: 'PATCH', body: data });
export const deleteProduct = (id) => request(`/products/${id}/`, { method: 'DELETE' });

// Public site: NEVER sends the panel token.
export async function fetchPublicProducts(params) {
  try {
    return (await request('/products/', { params, auth: false })) || [];
  } catch (err) {
    if (err.status === 404) return [];
    throw err;
  }
}

/* Product detail for the public page (/produto/:id). No panel token, so a
   logged-in editor does not open an inactive product page as if a visitor.
   Throws (404) when the product is not available. */
export const fetchPublicProduct = (id) => request(`/products/${id}/`, { auth: false });

export async function fetchStoreProducts(storeSlug) {
  const all = await fetchPublicProducts();
  return (all || []).filter((p) => (p.links || []).some((l) => l.loja_slug === storeSlug));
}

/* ------------------------------ Product media ------------------------------ */

/* Product image: one file per request (multipart, `image` field). */
export function uploadProductImage(productId, file, { alt_text = '', position } = {}) {
  const fd = new FormData();
  fd.append('image', file);
  if (alt_text) fd.append('alt_text', alt_text);
  if (position !== undefined && position !== null) fd.append('position', String(position));
  return request(`/products/${productId}/images/`, { method: 'POST', body: fd });
}

export const deleteProductImage = (productId, imageId) =>
  request(`/products/${productId}/images/${imageId}/`, { method: 'DELETE' });

/* Image order: the first image is the cover shown in the catalog.
   Legacy endpoint — prefer orderProductMedia, which handles images and videos
   in a single list. */
export const orderProductImages = (productId, ids) =>
  request(`/products/${productId}/images/order/`, { method: 'POST', body: { ids } });

/* Product video: one file per request (multipart, `video` field).
   `poster` is optional — the panel generates a frame of the video itself. */
export function uploadProductVideo(productId, file, { poster = null, alt_text = '', position } = {}) {
  const fd = new FormData();
  fd.append('video', file);
  if (poster) fd.append('poster', poster);
  if (alt_text) fd.append('alt_text', alt_text);
  if (position !== undefined && position !== null) fd.append('position', String(position));
  return request(`/products/${productId}/videos/`, { method: 'POST', body: fd });
}

export const deleteProductVideo = (productId, videoId) =>
  request(`/products/${productId}/videos/${videoId}/`, { method: 'DELETE' });

/* Single order for images and videos: the first media is the catalog cover.
   `items` = [{ type: 'image', id: 3 }, { type: 'video', id: 1 }, ...] */
export const orderProductMedia = (productId, items) =>
  request(`/products/${productId}/media/order/`, { method: 'POST', body: { items } });

/* --------------------- Specification combos --------------------- */

export const fetchSpecTemplates = (params) => request('/spec-templates/', { params });
export const createSpecTemplate = (data) => request('/spec-templates/', { method: 'POST', body: data });
export const updateSpecTemplate = (id, data) => request(`/spec-templates/${id}/`, { method: 'PATCH', body: data });
export const deleteSpecTemplate = (id) => request(`/spec-templates/${id}/`, { method: 'DELETE' });

/* ------------------------- Stores and attributes ---------------------------------- */

// Panel: with token (also sees inactive stores).
export const fetchStores = () => request('/stores/');
export const createStore = (data) => request('/stores/', { method: 'POST', body: data });
export const updateStore = (slug, data) => request(`/stores/${slug}/`, { method: 'PATCH', body: data });
export const deleteStore = (slug) => request(`/stores/${slug}/`, { method: 'DELETE' });

// Public site: NEVER sends the panel token, and still filters on the client.
export async function fetchPublicStores() {
  try {
    const list = (await request('/stores/', { auth: false })) || [];
    return list.filter((s) => s.is_active !== false);
  } catch (err) {
    if (err.status === 404) return [];
    throw err;
  }
}

/* Markets (countries). Single source shared with the site's top selector
   (market.jsx): the panel uses the same list in the product modal. When the
   database has no markets yet (/api/markets/ returns []), it falls back to the
   reserve list the site already shows — so panel and top bar display the same
   countries. */
export async function fetchMarkets() {
  let list = [];
  try {
    list = (await request('/markets/', { auth: false })) || [];
  } catch (err) {
    if (err.status !== 404) throw err;
  }

  if (list.length) {
    return list.map((m) => ({
      code: m.code,
      name: m.name,
      currency: m.currency || '',
      is_active: m.is_active !== false,
      position: m.position || 0,
    }));
  }

  return FALLBACK_MARKETS.map((m, index) => ({
    ...m,
    is_active: true,
    position: index + 1,
  }));
}

/* Catalog of specification keys (suggestions for the Key field). */
export const fetchAttributes = (params) => request('/attributes/', { params });
export const createAttribute = (data) => request('/attributes/', { method: 'POST', body: data });
export const updateAttribute = (id, data) => request(`/attributes/${id}/`, { method: 'PATCH', body: data });
export const deleteAttribute = (id) => request(`/attributes/${id}/`, { method: 'DELETE' });

/* ----------------------------- Offer click tracking ----------------------------- */

export const fetchLinkStats = (params) => request('/links/stats/', { params });

/* Address the site must open for an offer: goes through the backend, which
   counts the click and redirects to the store. */
export function offerUrl(link) {
  if (!link) return '';
  return link.click_url || link.url || '';
}

/* --------------------------- Product page visits ------------------------------- */

/* Visit statistics + CTR (panel). */
export const fetchProductStats = (params) => request('/products/stats/', { params });

/* Product page beacon (/produto/:id): counts the visit without blocking the
   render and without a token (the endpoint is public). Fails silently — a
   metric must never get in the way of navigation. */
export function trackProductView(productId) {
  if (!productId) return;
  request(`/products/${productId}/view/`, { method: 'POST', auth: false }).catch(() => {});
}

/* --------------------------------- Gifts ---------------------------------- */

export const listGifts = () => request('/gifts/', { params: { incluir_inativos: 1 } });

export async function fetchGifts() {
  try {
    return (await request('/gifts/', { params: { ativos: 1 }, auth: false })) || [];
  } catch (err) {
    if (err.status === 404) return [];
    throw err;
  }
}

export const createGift = (data) => request('/gifts/', { method: 'POST', body: data });
export const updateGift = (slug, data) => request(`/gifts/${slug}/`, { method: 'PATCH', body: data });
export const deleteGift = (slug) => request(`/gifts/${slug}/`, { method: 'DELETE' });

export function uploadGiftMedia(
  slug,
  file,
  { alt_text = '', caption = '', position, display_seconds, link = '' } = {}
) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('alt_text', alt_text);
  fd.append('caption', caption);
  if (link) fd.append('link', link);
  if (position !== undefined && position !== null) fd.append('position', String(position));
  if (display_seconds !== undefined && display_seconds !== null && display_seconds !== '') {
    fd.append('display_seconds', String(display_seconds).replace(',', '.'));
  }
  return request(`/gifts/${slug}/media/`, { method: 'POST', body: fd });
}

export const updateGiftMedia = (slug, id, data) =>
  request(`/gifts/${slug}/media/${id}/`, { method: 'PATCH', body: data });

export const deleteGiftMedia = (slug, id) =>
  request(`/gifts/${slug}/media/${id}/`, { method: 'DELETE' });

export const orderGiftMedia = (slug, ids) =>
  request(`/gifts/${slug}/media/order/`, { method: 'POST', body: { ids } });

/* --------------------------------- Articles ----------------------------------- */

export const fetchArticleTags = () => request('/articles/tags/', { auth: false });

export async function fetchArticles(params, { auth = false } = {}) {
  try {
    return (await request('/articles/', { params, auth })) || [];
  } catch (err) {
    if (err.status === 404) return [];
    throw err;
  }
}

export const fetchArticle = (slug, { auth = false } = {}) =>
  request(`/articles/${slug}/`, { auth });

export const listArticles = (params) => request('/articles/', { params });
export const createArticle = (data) => request('/articles/', { method: 'POST', body: data });
export const updateArticle = (slug, data) => request(`/articles/${slug}/`, { method: 'PATCH', body: data });
export const deleteArticle = (slug) => request(`/articles/${slug}/`, { method: 'DELETE' });

export const uploadBlockImage = (slug, blockId, file) => {
  const fd = new FormData();
  fd.append('image', file);
  return request(`/articles/${slug}/blocks/${blockId}/image/`, { method: 'POST', body: fd });
};

export const removeBlockImage = (slug, blockId) => {
  const fd = new FormData();
  fd.append('remove', '1');
  return request(`/articles/${slug}/blocks/${blockId}/image/`, { method: 'POST', body: fd });
};

export const uploadBlockVideo = (slug, blockId, file) => {
  const fd = new FormData();
  fd.append('video', file);
  return request(`/articles/${slug}/blocks/${blockId}/video/`, { method: 'POST', body: fd });
};

export const removeBlockVideo = (slug, blockId) => {
  const fd = new FormData();
  fd.append('remove', '1');
  return request(`/articles/${slug}/blocks/${blockId}/video/`, { method: 'POST', body: fd });
};

/* --------------------------- Site settings ---------------------------- */

export const fetchSiteSettings = () => request('/home/');
export const saveSiteSettings = (body) => request('/home/', { method: 'PATCH', body });

/* -------------------------------- Authentication -------------------------------- */

export function isAuthenticated() {
  return Boolean(getToken());
}

export async function login(username, password) {
  const data = await request('/auth/login/', {
    method: 'POST',
    body: { username, password },
    auth: false,
  });
  if (!data?.key) throw new Error('Resposta inesperada do servidor.');
  setToken(data.key);
  return data;
}

export async function logout() {
  try {
    await request('/auth/logout/', { method: 'POST' });
  } catch {
    /* token already invalid — just clear the client */
  }
  clearToken();
}

export const fetchMe = () => request('/auth/user/');

/* ------------------------------ Presentation ---------------------------------- */

export function productImage(product) {
  return mediaUrl(product?.images?.[0]);
}

export function giftMedia(gift) {
  return [...(gift?.media || [])].sort(
    (a, b) => (a.position || 0) - (b.position || 0) || (a.id || 0) - (b.id || 0)
  );
}

export function giftImage(gift) {
  const first = giftMedia(gift)[0];
  if (first) {
    return first.poster_url || (first.kind === 'video' ? '' : first.url) || '';
  }
  return gift?.imagem ? mediaUrl(gift.imagem) : '';
}

export function giftGeneralLink(gift) {
  return (gift?.link || '').trim();
}

export function giftProductLink(gift) {
  const product = (gift?.products || [])[0];
  if (product?.name) return `/produtos?q=${encodeURIComponent(product.name)}`;
  return '';
}

export function giftFrameLink(gift, media) {
  const fromMedia = (media?.link || '').trim();
  if (fromMedia) return fromMedia;

  const general = giftGeneralLink(gift);
  if (general) return general;

  const product = giftProductLink(gift);
  if (product) return product;

  return offerUrl((gift?.offers || [])[0]);
}

export function giftCtaLink(gift, media) {
  const general = giftGeneralLink(gift);
  if (general) return general;
  const offer = offerUrl((gift?.offers || [])[0]);
  if (offer) return offer;
  return giftFrameLink(gift, media);
}

export function giftSituacao(gift, agora = Date.now()) {
  if (!gift) return '';
  if (gift.is_active === false) return 'Inativo';
  if (gift.starts_at && new Date(gift.starts_at).getTime() > agora) return 'Agendado';
  if (gift.ends_at && new Date(gift.ends_at).getTime() < agora) return 'Expirado';
  return 'Ativo';
}

export function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return d ? `${d}/${m}/${y}` : iso;
}

export function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeDecimal(value) {
  if (value === '' || value === null || value === undefined) return null;
  const raw = String(value).trim().replace(/\s/g, '');
  if (!raw) return null;
  const lastComma = raw.lastIndexOf(',');
  const lastDot = raw.lastIndexOf('.');
  let normalized = raw;
  if (lastComma > lastDot) normalized = raw.replace(/\./g, '').replace(',', '.');
  return Number.isFinite(Number(normalized)) ? normalized : null;
}

export function productToPayload(form, attributes) {
  const payload = {
    name: form.name.trim(),
    brand: form.brand.trim(),
    summary: form.summary || '',
    editorial_notes: form.editorial_notes || '',
    keywords: form.keywords || '',
    category: form.category,
    is_active: Boolean(form.is_active),
    reference_price: normalizeDecimal(form.reference_price),
    // Ad locality: an empty list = shows up in every market.
    markets: (form.markets || []).map((code) => String(code).toUpperCase()),
    // Characteristics in Key/Value form.
    // The VALUE IS OPTIONAL: the characteristic is saved even without a value
    // (empty value_text / null value_number). Only the key is required.
    specifications: (form.specifications || [])
      .filter((s) => String(s.chave || '').trim() !== '')
      .map((s, index) => {
        const attr = (attributes || []).find((a) => a.id === s.attribute);
        const text = String(s.valor ?? '').trim();
        const item = {
          attribute: s.attribute || null,
          key: String(s.chave).trim(),
          value_text: text,
          position: index,
        };
        if (attr?.value_type === 'number' && text !== '') {
          const num = normalizeDecimal(text);
          if (num !== null) {
            item.value_number = num;
            item.value_text = String(num);
          }
        }
        return item;
      }),
    affiliate_links: (form.affiliate_links || [])
      .filter((l) => String(l.url || '').trim())
      .map((l, index) => ({
        store: l.store || null,
        country: l.country || null,
        url: String(l.url).trim(),
        price_text: l.price_text || '',
        position: index,
        is_active: l.is_active !== false,
      })),
  };

  const slug = (form.slug || '').trim();
  if (slug) payload.slug = slug;

  return payload;
}

export { mediaUrl };