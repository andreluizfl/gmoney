import React, { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import { mediaUrl } from '../lib/api';
import { SiteSettingsProvider, useSiteSettings } from '../lib/siteSettings';
import { useI18n } from '../lib/i18n';

export default function Layout() {
  return (
    <SiteSettingsProvider>
      <SiteShell />
    </SiteSettingsProvider>
  );
}

function SiteShell() {
  const s = useSiteSettings();

  // Favicon vindo das configurações
  useEffect(() => {
    if (!s.favicon) return;
    const href = mediaUrl(s.favicon);
    let link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'icon');
      document.head.appendChild(link);
    }
    link.setAttribute('href', href);
  }, [s.favicon]);

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-neutral-950 text-neutral-100">
      {/* Marca d'água — mesmo padrão da referência (gmoneyconsultoria/Layout.jsx) */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden"
      >
        <span className="select-none text-[22vw] font-black leading-none tracking-[0.1em] text-white/[0.02]">
          GMONEY
        </span>
      </div>

      <Navbar />
      <main className="relative z-10 flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

function Footer() {
  const s = useSiteSettings();
  const { t } = useI18n();

  const year = new Date().getFullYear();
  const nome = (s.site_name || '').trim();
  const copyright = (s.footer_copyright || '').trim() || `© ${year} ${nome}`.trim();
  const texto = (s.footer_text || '').trim();
  const email = (s.contact_email || '').trim();
  const telefone = (s.contact_phone || '').trim();
  const whatsapp = (s.contact_whatsapp || '').replace(/\D/g, '');
  const horario = (s.contact_hours || '').trim();
  const logo = mediaUrl(s.secondary_logo || '');

  const temContato = email || telefone || whatsapp || horario;

  return (
    <footer className="relative z-10 mt-16 border-t border-[#D4AF37]/20 px-5 py-8">
      <div className="mx-auto flex max-w-[72rem] flex-col gap-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-md text-center sm:text-left">
            {logo && (
              <img
                src={logo}
                alt={nome}
                className="mx-auto h-8 w-auto max-w-[160px] object-contain sm:mx-0"
              />
            )}
            {nome && (
              <p className={`text-sm font-bold text-[#D4AF37] ${logo ? 'mt-2' : ''}`}>{nome}</p>
            )}
            {(s.tagline || '').trim() && (
              <p className="mt-1 text-xs text-neutral-500">{(s.tagline || '').trim()}</p>
            )}
            {texto && (
              <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-neutral-500">
                {texto}
              </p>
            )}
          </div>

          {temContato && (
            <div className="space-y-1 text-center text-xs text-neutral-500 sm:text-right">
              {telefone && (
                <p>
                  <a
                    href={`tel:${telefone.replace(/\D/g, '')}`}
                    className="transition hover:text-[#D4AF37]"
                  >
                    {telefone}
                  </a>
                </p>
              )}
              {whatsapp && (
                <p>
                  <a
                    href={`https://wa.me/${whatsapp}`}
                    target="_blank"
                    rel="noreferrer"
                    className="transition hover:text-[#D4AF37]"
                  >
                    {t('contact.whatsapp')}
                  </a>
                </p>
              )}
              {email && (
                <p>
                  <a
                    href={`mailto:${email}`}
                    className="break-all transition hover:text-[#D4AF37]"
                  >
                    {email}
                  </a>
                </p>
              )}
              {horario && <p>{horario}</p>}
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-2 border-t border-[#D4AF37]/10 pt-4 text-center text-[11px] text-neutral-600 sm:flex-row sm:justify-between sm:text-left">
          <p>{copyright}</p>
        </div>
      </div>
    </footer>
  );
}