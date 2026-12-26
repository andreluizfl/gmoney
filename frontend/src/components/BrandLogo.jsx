import React from 'react';
import { useLogoEffect } from '../lib/logoEffect';

/*
 * Logo with the transparency effects defined in the settings panel (chroma
 * key and/or transparency gradient). When no effect is enabled it renders the
 * original image, so PNGs with an alpha channel keep their own transparency.
 */
export default function BrandLogo({ src, alt = '', effect, className, style, ...rest }) {
  const resolved = useLogoEffect(src, effect);

  if (!src || !resolved) return null;

  return (
    <img
      src={resolved}
      alt={alt}
      className={className}
      style={style}
      draggable={false}
      {...rest}
    />
  );
}