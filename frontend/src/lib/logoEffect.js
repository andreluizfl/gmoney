import { useEffect, useRef, useState } from 'react';

/*
 * Logo transparency effects, applied in the browser with a canvas:
 *
 *  - chroma key: removes a single background colour (configurable colour and
 *    tolerance), turning it into transparency — for logos without an alpha
 *    channel;
 *  - transparency gradient: multiplies the alpha by a linear (8 directions) or
 *    radial gradient;
 *  - clip: recorta o logo em círculo (radial) ou no maior quadrado central
 *    (quadrangular).
 *
 * Cada logo tem a sua própria configuração: os campos chegam prefixados com o
 * nome do campo de imagem (primary_logo_*, secondary_logo_*).
 *
 * When no effect is enabled the original image is returned untouched, so
 * PNGs with an alpha channel keep their own transparency.
 */

export const LOGO_GRADIENT_DIRECTIONS = [
  { value: 'to top', label: 'Para cima' },
  { value: 'to bottom', label: 'Para baixo' },
  { value: 'to left', label: 'Para a esquerda' },
  { value: 'to right', label: 'Para a direita' },
  { value: 'to top right', label: 'Para cima e à direita' },
  { value: 'to bottom right', label: 'Para baixo e à direita' },
  { value: 'to bottom left', label: 'Para baixo e à esquerda' },
  { value: 'to top left', label: 'Para cima e à esquerda' },
];

export const LOGO_CLIP_TYPES = [
  { value: 'radial', label: 'Radial (círculo)' },
  { value: 'square', label: 'Quadrangular (quadrado)' },
];

const DIRECTION_VECTORS = {
  'to top': { x: 0, y: -1 },
  'to bottom': { x: 0, y: 1 },
  'to left': { x: -1, y: 0 },
  'to right': { x: 1, y: 0 },
  'to top right': { x: 1, y: -1 },
  'to bottom right': { x: 1, y: 1 },
  'to bottom left': { x: -1, y: 1 },
  'to top left': { x: -1, y: -1 },
};

/* Longest side of the working canvas — keeps big uploads fast. */
const MAX_SIDE = 1600;
/* RGB cube diagonal: the largest possible distance between two colours. */
const MAX_DISTANCE = 441.6729559300637;
/* Largura da borda suave do recorte radial (fração do raio). */
const CLIP_FEATHER = 0.02;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const numberOr = (value, fallback) => {
  if (value === '' || value === null || value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

/* Reads the effect fields of ONE logo out of the settings object.
   `kind` is 'primary' or 'secondary' — each logo has its own fields. */
export function logoEffectFromSettings(settings, kind = 'primary') {
  const prefix = `${kind}_logo_`;
  const read = (name) => settings?.[`${prefix}${name}`];

  return {
    chroma_enabled: Boolean(read('chroma_enabled')),
    chroma_color: read('chroma_color') || '#000000',
    chroma_tolerance: numberOr(read('chroma_tolerance'), 12),
    gradient_enabled: Boolean(read('gradient_enabled')),
    gradient_type: read('gradient_type') || 'linear',
    gradient_direction: read('gradient_direction') || 'to bottom',
    gradient_start: numberOr(read('gradient_start'), 100),
    gradient_end: numberOr(read('gradient_end'), 0),
    clip_enabled: Boolean(read('clip_enabled')),
    clip_type: read('clip_type') === 'square' ? 'square' : 'radial',
  };
}

export function hasLogoEffect(effect) {
  return Boolean(
    effect?.chroma_enabled || effect?.gradient_enabled || effect?.clip_enabled
  );
}

function effectKeyOf(effect) {
  return [
    effect?.chroma_enabled ? 1 : 0,
    effect?.chroma_color || '',
    Number(effect?.chroma_tolerance ?? 0),
    effect?.gradient_enabled ? 1 : 0,
    effect?.gradient_type || '',
    effect?.gradient_direction || '',
    Number(effect?.gradient_start ?? 0),
    Number(effect?.gradient_end ?? 0),
    effect?.clip_enabled ? 1 : 0,
    effect?.clip_type || '',
  ].join('|');
}

function hexToRgb(hex) {
  const raw = String(hex || '').trim().replace('#', '');
  const full = raw.length === 3 ? raw.split('').map((char) => char + char).join('') : raw;
  const value = parseInt(full, 16);
  if (full.length !== 6 || !Number.isFinite(value)) return { r: 0, g: 0, b: 0 };
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function loadImage(src, withCors) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (withCors) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image load failed'));
    image.src = src;
  });
}

/*
 * Returns an object URL with the effect applied, or an empty string when the
 * original image must be used (no effect, load failure, or a canvas tainted by
 * a media host without CORS).
 */
export async function processLogoSrc(src, effect) {
  if (typeof document === 'undefined' || !src || !hasLogoEffect(effect)) return '';

  let image;
  try {
    image = await loadImage(src, true);
  } catch {
    try {
      image = await loadImage(src, false);
    } catch {
      return '';
    }
  }

  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  if (!naturalWidth || !naturalHeight) return '';

  const scale = Math.min(1, MAX_SIDE / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return '';

  context.drawImage(image, 0, 0, width, height);

  let imageData;
  try {
    imageData = context.getImageData(0, 0, width, height);
  } catch {
    /* Tainted canvas (media without CORS): keep the original image. */
    return '';
  }

  const pixels = imageData.data;

  const useChroma = Boolean(effect.chroma_enabled);
  const chroma = useChroma ? hexToRgb(effect.chroma_color) : null;
  const tolerance = clamp(Number(effect.chroma_tolerance ?? 0), 0, 100) / 100;
  const threshold = tolerance * MAX_DISTANCE;
  /* Soft edge: pixels just above the threshold fade out instead of cutting. */
  const feather = threshold * 0.6;

  const useGradient = Boolean(effect.gradient_enabled);
  const radial = effect.gradient_type === 'radial';
  const vector = DIRECTION_VECTORS[effect.gradient_direction] || DIRECTION_VECTORS['to bottom'];
  const denominator = Math.abs(vector.x) + Math.abs(vector.y) || 1;
  const startAlpha = clamp(Number(effect.gradient_start ?? 100), 0, 100) / 100;
  const endAlpha = clamp(Number(effect.gradient_end ?? 0), 0, 100) / 100;

  const useClip = Boolean(effect.clip_enabled);
  const clipRadial = effect.clip_type !== 'square';
  /* Quadrangular: o maior quadrado centralizado que cabe na imagem. */
  const clipSide = Math.min(width, height);
  const clipLeft = Math.floor((width - clipSide) / 2);
  const clipTop = Math.floor((height - clipSide) / 2);

  for (let y = 0; y < height; y += 1) {
    const v = height > 1 ? y / (height - 1) : 0.5;
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      let alpha = pixels[index + 3] / 255;
      if (alpha === 0) continue;

      const u = width > 1 ? x / (width - 1) : 0.5;

      if (chroma) {
        const dr = pixels[index] - chroma.r;
        const dg = pixels[index + 1] - chroma.g;
        const db = pixels[index + 2] - chroma.b;
        const distance = Math.sqrt(dr * dr + dg * dg + db * db);
        if (distance <= threshold) {
          alpha = 0;
        } else if (feather > 0 && distance <= threshold + feather) {
          alpha *= (distance - threshold) / feather;
        }
      }

      if (alpha > 0 && useGradient) {
        let position;
        if (radial) {
          const dx = 2 * u - 1;
          const dy = 2 * v - 1;
          position = Math.min(1, Math.sqrt(dx * dx + dy * dy) / Math.SQRT2);
        } else {
          position =
            0.5 + (0.5 * (vector.x * (2 * u - 1) + vector.y * (2 * v - 1))) / denominator;
          position = clamp(position, 0, 1);
        }
        alpha *= clamp(startAlpha + (endAlpha - startAlpha) * position, 0, 1);
      }

      if (alpha > 0 && useClip) {
        if (clipRadial) {
          /* Elipse inscrita na imagem, com borda suave. */
          const dx = 2 * u - 1;
          const dy = 2 * v - 1;
          const radius = Math.sqrt(dx * dx + dy * dy);
          alpha *= clamp((1 - radius) / CLIP_FEATHER, 0, 1);
        } else if (
          x < clipLeft ||
          x >= clipLeft + clipSide ||
          y < clipTop ||
          y >= clipTop + clipSide
        ) {
          alpha = 0;
        }
      }

      pixels[index + 3] = Math.round(clamp(alpha, 0, 1) * 255);
    }
  }

  context.putImageData(imageData, 0, 0);

  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve('');
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve('');
        return;
      }
      resolve(URL.createObjectURL(blob));
    }, 'image/png');
  });
}

/*
 * Hook: returns the processed image URL, or the original `src` when no effect
 * applies (or when processing is not possible).
 */
export function useLogoEffect(src, effect) {
  const effectKey = effectKeyOf(effect);
  const [processed, setProcessed] = useState('');
  const lastUrlRef = useRef('');
  const lastSrcRef = useRef('');

  useEffect(() => {
    let alive = true;

    /* Trocou de arquivo: o resultado do logo anterior não pode continuar na
       tela enquanto o novo é processado. */
    if (lastSrcRef.current !== src) {
      lastSrcRef.current = src;
      setProcessed('');
    }

    if (!src || !hasLogoEffect(effect)) {
      setProcessed('');
      return () => {
        alive = false;
      };
    }

    processLogoSrc(src, effect)
      .then((url) => {
        if (!alive) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (!url) {
          setProcessed('');
          return;
        }
        const previous = lastUrlRef.current;
        lastUrlRef.current = url;
        setProcessed(url);
        if (previous) URL.revokeObjectURL(previous);
      })
      .catch(() => {
        /* Falha no processamento: cai para a imagem original. */
        if (alive) setProcessed('');
      });

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, effectKey]);

  /* Releases the last object URL when the component goes away. */
  useEffect(
    () => () => {
      if (lastUrlRef.current) URL.revokeObjectURL(lastUrlRef.current);
      lastUrlRef.current = '';
    },
    []
  );

  return processed || src;
}