import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X, Phone, Mail, Clock, MessageCircle, Info } from 'lucide-react';
import { NAV } from '../data/site';
import { mediaUrl } from '../lib/api';
import { useSiteSettings } from '../lib/siteSettings';
import { useI18n } from '../lib/i18n';
import { useMarket } from '../lib/market';
import { logoEffectFromSettings } from '../lib/logoEffect';
import BrandLogo from './BrandLogo';
import LocaleMenu from './LocaleMenu';
import MarketMenu from './MarketMenu';

function ContactModal({ onClose }) {
  const s = useSiteSettings();
  const { t } = useI18n();

  const nome = (s.site_name || '').trim();
  const telefone = (s.contact_phone || '').trim();
  const whatsapp = (s.contact_whatsapp || '').replace(/\D/g, '');
  const email = (s.contact_email || '').trim();
  const horario = (s.contact_hours || '').trim();
  const temContato = telefone || whatsapp || email || horario;

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-[#D4AF37]/40 bg-neutral-900 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-[#D4AF37]">
            {nome ? t('contact.title', { name: nome }) : t('nav.contact')}
          </h3>
          <button onClick={onClose} className="text-sm text-neutral-400 hover:text-white">
            {t('common.close')} ✕
          </button>
        </div>

        {temContato ? (
          <div className="space-y-3 text-sm">
            {telefone && (
              <a
                href={`tel:${telefone.replace(/\D/g, '')}`}
                className="flex items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-950/60 px-4 py-3 text-neutral-200 transition hover:border-[#D4AF37]/60"
              >
                <Phone className="h-4 w-4 text-[#D4AF37]" strokeWidth={1.75} />
                <span>
                  <span className="block text-xs text-neutral-500">{t('contact.phone')}</span>
                  {telefone}
                </span>
              </a>
            )}

            {whatsapp && (
              <a
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-950/60 px-4 py-3 text-neutral-200 transition hover:border-[#D4AF37]/60"
              >
                <MessageCircle className="h-4 w-4 text-[#D4AF37]" strokeWidth={1.75} />
                <span>
                  <span className="block text-xs text-neutral-500">{t('contact.whatsapp')}</span>
                  {s.contact_whatsapp}
                </span>
              </a>
            )}

            {email && (
              <a
                href={`mailto:${email}`}
                className="flex items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-950/60 px-4 py-3 text-neutral-200 transition hover:border-[#D4AF37]/60"
              >
                <Mail className="h-4 w-4 text-[#D4AF37]" strokeWidth={1.75} />
                <span className="min-w-0">
                  <span className="block text-xs text-neutral-500">{t('contact.email')}</span>
                  <span className="break-all">{email}</span>
                </span>
              </a>
            )}

            {horario && (
              <p className="flex items-center gap-2 pt-1 text-xs text-neutral-500">
                <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
                {horario}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-neutral-500">{t('contact.empty')}</p>
        )}
      </div>
    </div>
  );
}

/* Fixed notice (not a pop-up) shown right below the navbar when the visitor's
   country is not a sales region. */
function GeoNotice() {
  const { marketUnavailable } = useMarket();
  const { t } = useI18n();

  if (!marketUnavailable) return null;

  return (
    <div className="border-t border-[#D4AF37]/20 bg-[#D4AF37]/10">
      <p className="mx-auto flex max-w-[72rem] items-center gap-2 px-5 py-2 text-xs text-[#D4AF37]">
        <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
        {t('geo.unavailable')}
      </p>
    </div>
  );
}

export default function Navbar() {
  const [contactOpen, setContactOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const s = useSiteSettings();
  const { t } = useI18n();

  useEffect(() => setMobileOpen(false), [pathname]);

  const nome = (s.site_name || 'Gmoney Club X').trim();
  const tagline = (s.tagline || '').trim();
  const logoNavbar = mediaUrl(s.secondary_logo || '');
  /* Transparency configured in the settings panel (chroma key / gradient). */
  const logoEffect = logoEffectFromSettings(s, 'secondary');

  const linkCls = ({ isActive }) =>
    `rounded-lg px-3 py-2 text-sm transition-colors ${
      isActive ? 'font-semibold text-[#D4AF37]' : 'text-neutral-300 hover:text-[#D4AF37]'
    }`;

  const navLabels = {
    '/': t('nav.home'),
    '/produtos': t('nav.products'),
    '/presentes': t('nav.gifts'),
    '/afiliadas': t('nav.stores'),
    '/artigos': t('nav.articles'),
  };

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-neutral-800 bg-neutral-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-[72rem] items-center justify-between gap-4 px-5 py-3">
                    <Link to="/" className="flex shrink-0 items-center gap-2" title={nome}>
            {logoNavbar ? (
              <BrandLogo
                src={logoNavbar}
                alt={nome}
                effect={logoEffect}
                className="h-10 w-auto max-w-[180px] object-contain"
              />
            ) : (
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#D4AF37] text-lg font-black text-black">
                {(nome || 'G').slice(0, 1).toUpperCase()}
              </span>
            )}

            {/* Nome do site (Configurações → Identidade): aparece sempre, com ou sem logo. */}
            {nome && (
              <span className={logoNavbar ? 'hidden leading-tight sm:block' : 'leading-tight'}>
                <span className="block text-sm font-black uppercase tracking-[0.2em] text-[#D4AF37]">
                  {nome}
                </span>
                {tagline && (
                  <span className="block text-[10px] uppercase tracking-[0.3em] text-neutral-500">
                    {tagline}
                  </span>
                )}
              </span>
            )}
          </Link>

          <nav className="hidden items-center gap-1 lg:flex">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} className={linkCls}>
                {navLabels[item.to] || item.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => setContactOpen(true)}
              className="rounded-lg px-3 py-2 text-sm text-neutral-300 transition-colors hover:text-[#D4AF37]"
            >
              {t('nav.contact')}
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 sm:flex">
              <MarketMenu />
              <LocaleMenu />
            </div>
            <button
              className="rounded-lg border border-neutral-800 p-2 text-neutral-300 lg:hidden"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={t('nav.openMenu')}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        <GeoNotice />

        {mobileOpen && (
          <nav className="flex flex-col gap-1 border-t border-neutral-800 px-5 py-3 lg:hidden">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} className={linkCls}>
                {navLabels[item.to] || item.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => setContactOpen(true)}
              className="rounded-lg px-3 py-2 text-left text-sm text-neutral-300 hover:text-[#D4AF37]"
            >
              {t('nav.contact')}
            </button>
            <div className="mt-2 flex items-center gap-2">
              <MarketMenu />
              <LocaleMenu />
            </div>
          </nav>
        )}
      </header>
      {contactOpen && <ContactModal onClose={() => setContactOpen(false)} />}
    </>
  );
}