import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { fetchSiteSettings } from './store';
import { SITE } from '../data/site';

/* Values used only while the API has not answered (or if it fails). */
export const DEFAULT_SITE_SETTINGS = {
  site_name: SITE.nome,
  tagline: '',
  header_title: '',
  header_subtitle: '',
  header_text: '',
  header_cta_label: '',
  header_cta_url: '',
  footer_text: '',
  footer_copyright: '',
  meta_description: '',
  contact_email: SITE.email,
  contact_phone: SITE.telefone,
  contact_whatsapp: '',
  contact_hours: SITE.horario,
  primary_logo: null,
  secondary_logo: null,
  favicon: null,

  /* Transparência do logo principal (configuração individual). */
  primary_logo_chroma_enabled: false,
  primary_logo_chroma_color: '#000000',
  primary_logo_chroma_tolerance: 12,
  primary_logo_gradient_enabled: false,
  primary_logo_gradient_type: 'linear',
  primary_logo_gradient_direction: 'to bottom',
  primary_logo_gradient_start: 100,
  primary_logo_gradient_end: 0,
  primary_logo_clip_enabled: false,
  primary_logo_clip_type: 'radial',

  /* Transparência do logo secundário (configuração individual). */
  secondary_logo_chroma_enabled: false,
  secondary_logo_chroma_color: '#000000',
  secondary_logo_chroma_tolerance: 12,
  secondary_logo_gradient_enabled: false,
  secondary_logo_gradient_type: 'linear',
  secondary_logo_gradient_direction: 'to bottom',
  secondary_logo_gradient_start: 100,
  secondary_logo_gradient_end: 0,
  secondary_logo_clip_enabled: false,
  secondary_logo_clip_type: 'radial',
};

const SiteSettingsContext = createContext(DEFAULT_SITE_SETTINGS);

export function SiteSettingsProvider({ children }) {
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchSiteSettings()
      .then((data) => {
        if (alive) setSettings(data && typeof data === 'object' ? data : {});
      })
      .catch(() => {
        if (alive) setSettings({});
      });
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo(
    () => ({ ...DEFAULT_SITE_SETTINGS, ...(settings || {}) }),
    [settings]
  );

  return (
    <SiteSettingsContext.Provider value={value}>{children}</SiteSettingsContext.Provider>
  );
}

export function useSiteSettings() {
  return useContext(SiteSettingsContext);
}