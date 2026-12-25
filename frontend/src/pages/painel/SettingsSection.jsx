import React, { useEffect, useMemo, useState } from 'react';
import {
  Save, RotateCcw, Image as ImageIcon, Globe, MessageSquare, Search,
  Palette, Building2, Phone, Upload,
} from 'lucide-react';
import { useAsync } from '../../lib/hooks';
import { fetchSiteSettings, saveSiteSettings } from '../../lib/store';
import { mediaUrl } from '../../lib/api';
import {
  LOGO_GRADIENT_DIRECTIONS, logoEffectFromSettings,
} from '../../lib/logoEffect';
import BrandLogo from '../../components/BrandLogo';
import {
  inputCls, labelCls, btnGold, btnGhost, SectionHeader, ErrorBox, PendingEndpoint,
} from './ui';

/* Fields of backend/siteconfig/models.py -> SiteSettings (SingletonModel) */
const CAMPOS = [
  'site_name', 'tagline',
  'header_title', 'header_subtitle', 'header_text', 'header_cta_label', 'header_cta_url',
  'footer_text', 'footer_copyright',
  'contact_email', 'contact_phone', 'contact_whatsapp', 'contact_hours',
  'primary_logo', 'secondary_logo', 'favicon',
  'logo_chroma_enabled', 'logo_chroma_color', 'logo_chroma_tolerance',
  'logo_gradient_enabled', 'logo_gradient_type', 'logo_gradient_direction',
  'logo_gradient_start', 'logo_gradient_end',
  'meta_description',
];

const IMAGENS = ['primary_logo', 'secondary_logo', 'favicon'];
const BOOLEANOS = ['logo_chroma_enabled', 'logo_gradient_enabled'];
const NUMEROS = ['logo_chroma_tolerance', 'logo_gradient_start', 'logo_gradient_end'];
const VAZIO = CAMPOS.reduce((acc, k) => ({ ...acc, [k]: '' }), {});

const somenteDigitos = (valor) => String(valor || '').replace(/\D/g, '');

// The serializer may return a string, a full URL or an object {url}.
function textoDe(valor) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'boolean') return valor ? 'true' : 'false';
  if (typeof valor === 'string') return valor;
  if (typeof valor === 'number') return String(valor);
  if (typeof valor === 'object') return valor.url || valor.imagem || '';
  return String(valor);
}

function Bloco({ icon: Icon, titulo, descricao, children }) {
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-5">
      <div className="mb-4 flex items-start gap-3">
        {/* wrapper */}
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 text-[#D4AF37]">
          <Icon className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-white">{titulo}</h3>
          {descricao && <p className="text-[11px] text-neutral-500">{descricao}</p>}
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

function Contador({ atual, max }) {
  const perto = atual > max * 0.9;
  return (
    /* wrapper */
    <span className={`ml-1 text-[10px] ${perto ? 'text-yellow-500' : 'text-neutral-600'}`}>
      {atual}/{max}
    </span>
  );
}

function CampoImagem({ chave, rotulo, valor, arquivo, onTexto, onArquivo, dica }) {
  const preview = useMemo(
    () => (arquivo ? URL.createObjectURL(arquivo) : mediaUrl(valor)),
    [arquivo, valor]
  );

  useEffect(
    () => () => {
      if (arquivo) URL.revokeObjectURL(preview);
    },
    [arquivo, preview]
  );

  return (
    <div>
      <label className={labelCls}>{rotulo}</label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-800 bg-neutral-900">
          {preview ? (
            <img src={preview} alt="" className="h-full w-full object-contain" />
          ) : (
            <ImageIcon className="h-5 w-5 text-neutral-700" strokeWidth={1.5} />
          )}
        </div>

        <input
          className={inputCls}
          value={valor}
          onChange={(e) => onTexto(e.target.value)}
          placeholder="branding/logo.png ou https://..."
        />

        <label className={`${btnGhost} cursor-pointer whitespace-nowrap text-center`}>
          <Upload className="mr-1.5 inline h-3.5 w-3.5" />
          {arquivo ? 'Trocar arquivo' : 'Enviar'}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              onArquivo(f);
              e.target.value = '';
            }}
          />
        </label>

        {valor || arquivo ? (
          <button
            type="button"
            onClick={() => {
              onArquivo(null);
              onTexto('');
            }}
            className="rounded-lg border border-red-900 px-3 py-2 text-xs text-red-300 hover:bg-red-950/60"
          >
            Remover
          </button>
        ) : null}
      </div>
      {arquivo && (
        <p className="mt-1 text-[11px] text-[#D4AF37]">Arquivo selecionado: {arquivo.name}</p>
      )}
      {dica && <p className="mt-1 text-[11px] text-neutral-600">{dica}</p>}
    </div>
  );
}

export default function SettingsSection() {
  const { data, loading, error, reload } = useAsync(() => fetchSiteSettings(), []);

  const [form, setForm] = useState(VAZIO);
  const [original, setOriginal] = useState(VAZIO);
  const [files, setFiles] = useState({ primary_logo: null, secondary_logo: null, favicon: null });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    const carregado = {};
    CAMPOS.forEach((k) => {
      carregado[k] = textoDe(data[k]);
    });
    setForm(carregado);
    setOriginal(carregado);
    setFiles({ primary_logo: null, secondary_logo: null, favicon: null });
  }, [data]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const alterados = useMemo(
    () => CAMPOS.filter((k) => form[k] !== original[k]),
    [form, original]
  );
  const temArquivo = IMAGENS.some((k) => files[k]);
  const temAlteracao = alterados.length > 0 || temArquivo;

  /* WhatsApp link preview — it is what the contact window button opens. */
  const waLink = useMemo(() => {
    const digitos = somenteDigitos(form.contact_whatsapp);
    return digitos.length >= 10 && digitos.length <= 15 ? `https://wa.me/${digitos}` : '';
  }, [form.contact_whatsapp]);

  const logoPreview = useMemo(
    () => (files.primary_logo ? URL.createObjectURL(files.primary_logo) : mediaUrl(form.primary_logo)),
    [files.primary_logo, form.primary_logo]
  );

  useEffect(
    () => () => {
      if (files.primary_logo) URL.revokeObjectURL(logoPreview);
    },
    [files.primary_logo, logoPreview]
  );

  /* Logo transparency currently being edited (drives the live preview). */
  const efeitoLogo = useMemo(
    () =>
      logoEffectFromSettings({
        logo_chroma_enabled: form.logo_chroma_enabled === 'true',
        logo_chroma_color: form.logo_chroma_color || '#000000',
        logo_chroma_tolerance: Number(form.logo_chroma_tolerance || 0),
        logo_gradient_enabled: form.logo_gradient_enabled === 'true',
        logo_gradient_type: form.logo_gradient_type || 'linear',
        logo_gradient_direction: form.logo_gradient_direction || 'to bottom',
        logo_gradient_start: Number(form.logo_gradient_start || 0),
        logo_gradient_end: Number(form.logo_gradient_end || 0),
      }),
    [
      form.logo_chroma_enabled,
      form.logo_chroma_color,
      form.logo_chroma_tolerance,
      form.logo_gradient_enabled,
      form.logo_gradient_type,
      form.logo_gradient_direction,
      form.logo_gradient_start,
      form.logo_gradient_end,
    ]
  );

  const gradienteRadial = form.logo_gradient_type === 'radial';

  function descartar() {
    setForm(original);
    setFiles({ primary_logo: null, secondary_logo: null, favicon: null });
    setErr(null);
    setMsg('');
  }

  async function submit(e) {
    e.preventDefault();
    setErr(null);
    setMsg('');

    if (!temAlteracao) {
      setMsg('Nenhuma alteração para salvar.');
      setTimeout(() => setMsg(''), 3000);
      return;
    }

    const email = (form.contact_email || '').trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setErr('Informe um e-mail de contato válido.');
      return;
    }

    const telefone = (form.contact_phone || '').trim();
    if (telefone && somenteDigitos(telefone).length < 8) {
      setErr('Telefone inválido: informe ao menos 8 dígitos (DDD + número).');
      return;
    }

    const whatsapp = somenteDigitos(form.contact_whatsapp);
    if (whatsapp && (whatsapp.length < 10 || whatsapp.length > 15)) {
      setErr('WhatsApp deve ter de 10 a 15 dígitos, com DDI. Ex.: 5516999999999.');
      return;
    }

    setSaving(true);
    try {
      const texto = {};
      alterados.forEach((k) => {
        if (IMAGENS.includes(k) && files[k]) return; // goes as a file
        if (BOOLEANOS.includes(k)) {
          texto[k] = form[k] === 'true';
          return;
        }
        if (NUMEROS.includes(k)) {
          texto[k] = Number(form[k] || 0);
          return;
        }
        let v = (form[k] || '').trim();
        // wa.me requires digits only: store it normalised, same as the backend.
        if (k === 'contact_whatsapp') v = somenteDigitos(v);
        texto[k] = IMAGENS.includes(k) && v === '' ? null : v;
      });

      if (temArquivo) {
        const fd = new FormData();
        Object.entries(texto).forEach(([k, v]) => {
          if (v === null) return; // do not send text for an image field
          fd.append(k, v);
        });
        IMAGENS.forEach((k) => {
          if (files[k]) fd.append(k, files[k]);
        });
        await saveSiteSettings(fd);
      } else {
        await saveSiteSettings(texto);
      }

      setMsg('Configurações salvas com sucesso.');
      setTimeout(() => setMsg(''), 3000);
      setFiles({ primary_logo: null, secondary_logo: null, favicon: null });
      reload();
    } catch (e2) {
      setErr(e2);
    } finally {
      setSaving(false);
    }
  }

  const pendenteEscrita = err && (err.status === 404 || err.status === 405);

  return (
    <section className="space-y-5">
      <SectionHeader
        title="Configurações"
        subtitle="Identidade, cabeçalho, rodapé, contato e SEO do site (registro único)."
        action={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={descartar}
              disabled={!temAlteracao || saving}
              className={`${btnGhost} inline-flex items-center gap-2 disabled:opacity-40`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Descartar
            </button>
            <button
              type="submit"
              form="form-configuracoes"
              disabled={!temAlteracao || saving}
              className={`${btnGold} inline-flex items-center gap-2`}
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </div>
        }
      />

      {msg && <p className="text-xs text-green-400">{msg}</p>}
      <ErrorBox error={err} />
      {pendenteEscrita && (
        <PendingEndpoint path="PATCH /api/home/" expected={CAMPOS} />
      )}

      {loading ? (
        <p className="text-sm text-neutral-500">Carregando configurações...</p>
      ) : error ? (
        <div className="rounded-xl border border-red-900 bg-red-950/40 p-6 text-center">
          <p className="text-sm text-red-300">
            Não foi possível carregar as configurações: {error.message}
          </p>
          <button onClick={reload} className="mt-3 text-xs text-[#D4AF37] underline underline-offset-4">
            Tentar novamente
          </button>
        </div>
      ) : (
        <form id="form-configuracoes" onSubmit={submit} className="grid gap-5 xl:grid-cols-[1fr_320px]">
          <div className="space-y-5">
            {/* IDENTITY */}
            <Bloco
              icon={Building2}
              titulo="Identidade"
              descricao="Nome e assinatura exibidos no site."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>
                    Nome do site
                    <Contador atual={form.site_name.length} max={120} />
                  </label>
                  <input
                    className={inputCls}
                    maxLength={120}
                    value={form.site_name}
                    onChange={(e) => set('site_name', e.target.value)}
                    placeholder="GMONEY Consultoria"
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    Tagline
                    <Contador atual={form.tagline.length} max={200} />
                  </label>
                  <input
                    className={inputCls}
                    maxLength={200}
                    value={form.tagline}
                    onChange={(e) => set('tagline', e.target.value)}
                    placeholder="A ficha técnica antes da decisão de compra"
                  />
                </div>
              </div>
            </Bloco>

            {/* HEADER */}
            <Bloco
              icon={Globe}
              titulo="Cabeçalho (home)"
              descricao="Bloco de destaque da página inicial."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>
                    Título
                    <Contador atual={form.header_title.length} max={200} />
                  </label>
                  <input
                    className={inputCls}
                    maxLength={200}
                    value={form.header_title}
                    onChange={(e) => set('header_title', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    Subtítulo
                    <Contador atual={form.header_subtitle.length} max={300} />
                  </label>
                  <input
                    className={inputCls}
                    maxLength={300}
                    value={form.header_subtitle}
                    onChange={(e) => set('header_subtitle', e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Texto</label>
                <textarea
                  rows={3}
                  className={inputCls}
                  value={form.header_text}
                  onChange={(e) => set('header_text', e.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>
                    Rótulo do botão (CTA)
                    <Contador atual={form.header_cta_label.length} max={60} />
                  </label>
                  <input
                    className={inputCls}
                    maxLength={60}
                    value={form.header_cta_label}
                    onChange={(e) => set('header_cta_label', e.target.value)}
                    placeholder="Ver produtos"
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    URL do botão (CTA)
                    <Contador atual={form.header_cta_url.length} max={300} />
                  </label>
                  <input
                    className={inputCls}
                    maxLength={300}
                    value={form.header_cta_url}
                    onChange={(e) => set('header_cta_url', e.target.value)}
                    placeholder="/produtos"
                  />
                </div>
              </div>
            </Bloco>

            {/* FOOTER */}
            <Bloco icon={Palette} titulo="Rodapé" descricao="Textos exibidos no fim das páginas.">
              <div>
                <label className={labelCls}>Texto do rodapé</label>
                <textarea
                  rows={2}
                  className={inputCls}
                  value={form.footer_text}
                  onChange={(e) => set('footer_text', e.target.value)}
                />
              </div>
              <div>
                <label className={labelCls}>
                  Direitos autorais
                  <Contador atual={form.footer_copyright.length} max={200} />
                </label>
                <input
                  className={inputCls}
                  maxLength={200}
                  value={form.footer_copyright}
                  onChange={(e) => set('footer_copyright', e.target.value)}
                />
              </div>
            </Bloco>

            {/* CONTACT */}
            <Bloco
              icon={Phone}
              titulo="Contato"
              descricao="Dados exibidos na janela de contato (navbar) e no rodapé do site."
            >
              <div>
                <label className={labelCls}>E-mail de contato</label>
                <input
                  type="email"
                  className={inputCls}
                  value={form.contact_email}
                  onChange={(e) => set('contact_email', e.target.value)}
                  placeholder="contato@exemplo.com.br"
                />
                <p className="mt-1 text-[11px] text-neutral-600">
                  Vira um link mailto: na janela de contato e no rodapé.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>
                    Telefone
                    <Contador atual={form.contact_phone.length} max={30} />
                  </label>
                  <input
                    className={inputCls}
                    maxLength={30}
                    value={form.contact_phone}
                    onChange={(e) => set('contact_phone', e.target.value)}
                    placeholder="(16) 99999-9999"
                  />
                  <p className="mt-1 text-[11px] text-neutral-600">
                    Pode usar máscara livre. No site vira um link tel: com os dígitos.
                  </p>
                </div>

                <div>
                  <label className={labelCls}>
                    WhatsApp
                    <Contador atual={form.contact_whatsapp.length} max={30} />
                  </label>
                  <input
                    className={inputCls}
                    maxLength={30}
                    value={form.contact_whatsapp}
                    onChange={(e) => set('contact_whatsapp', e.target.value)}
                    placeholder="5516999999999"
                  />
                  <p className="mt-1 text-[11px] text-neutral-600">
                    Somente números com DDI (55). É salvo normalizado, sem máscara.
                  </p>
                  {waLink && (
                    <p className="mt-1 break-all text-[11px] text-[#D4AF37]">
                      Link gerado: {waLink}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className={labelCls}>
                  Horário de atendimento
                  <Contador atual={form.contact_hours.length} max={120} />
                </label>
                <input
                  className={inputCls}
                  maxLength={120}
                  value={form.contact_hours}
                  onChange={(e) => set('contact_hours', e.target.value)}
                  placeholder="Seg a sex, 9h às 18h"
                />
                <p className="mt-1 text-[11px] text-neutral-600">
                  Aparece no rodapé da janela de contato. Deixe vazio para não exibir.
                </p>
              </div>
            </Bloco>

            {/* BRANDING */}
            <Bloco
              icon={ImageIcon}
              titulo="Marca e imagens"
              descricao="Logo principal, logo secundária e favicon."
            >
              <CampoImagem
                chave="primary_logo"
                rotulo="Logo principal"
                valor={form.primary_logo}
                arquivo={files.primary_logo}
                onTexto={(v) => set('primary_logo', v)}
                onArquivo={(f) => setFiles((s) => ({ ...s, primary_logo: f }))}
                dica="Aparece no topo do site. Enviar arquivo exige multipart em PATCH /api/home/."
              />
              <CampoImagem
                chave="secondary_logo"
                rotulo="Logo secundária"
                valor={form.secondary_logo}
                arquivo={files.secondary_logo}
                onTexto={(v) => set('secondary_logo', v)}
                onArquivo={(f) => setFiles((s) => ({ ...s, secondary_logo: f }))}
                dica="Versão alternativa (ex.: fundo claro ou versão reduzida)."
              />
              <CampoImagem
                chave="favicon"
                rotulo="Favicon"
                valor={form.favicon}
                arquivo={files.favicon}
                onTexto={(v) => set('favicon', v)}
                onArquivo={(f) => setFiles((s) => ({ ...s, favicon: f }))}
                dica="Ícone da aba do navegador (PNG ou ICO)."
              />
            </Bloco>

            {/* LOGO TRANSPARENCY */}
            <Bloco
              icon={ImageIcon}
              titulo="Transparência do logo"
              descricao="Remove a cor de fundo (chroma key) e/ou aplica um gradiente de transparência sobre o logo. Vale para a logo principal (home) e a secundária (navbar)."
            >
              {/* Live preview over a checkerboard, so transparency is visible */}
              <div className="flex flex-wrap items-center gap-4">
                <div
                  className="grid h-28 w-28 shrink-0 place-items-center overflow-hidden rounded-lg border border-neutral-800"
                  style={{
                    backgroundImage:
                      'repeating-conic-gradient(#1f1f1f 0% 25%, #121212 0% 50%)',
                    backgroundSize: '16px 16px',
                  }}
                >
                  {logoPreview ? (
                    <BrandLogo
                      src={logoPreview}
                      alt=""
                      effect={efeitoLogo}
                      className="max-h-full max-w-full object-contain p-2"
                    />
                  ) : (
                    <span className="px-2 text-center text-[11px] text-neutral-600">
                      Envie a logo principal para ver a pré-visualização
                    </span>
                  )}
                </div>
                <p className="max-w-sm text-[11px] leading-relaxed text-neutral-600">
                  PNG com canal alfa já é exibido com a transparência original — não precisa
                  ativar nada aqui. Use o chroma key quando o fundo for de uma cor única e o
                  gradiente para esmaecer o logo sobre o painel.
                </p>
              </div>

              {/* Chroma key */}
              <div className="rounded-lg border border-neutral-800 bg-neutral-900/40 p-4">
                <label className="flex items-center gap-2 text-sm text-neutral-200">
                  <input
                    type="checkbox"
                    checked={form.logo_chroma_enabled === 'true'}
                    onChange={(e) =>
                      set('logo_chroma_enabled', e.target.checked ? 'true' : 'false')
                    }
                    className="h-4 w-4 accent-[#D4AF37]"
                  />
                  Remover cor de fundo (chroma key)
                </label>

                <div className="mt-3 grid gap-4 sm:grid-cols-[auto_1fr]">
                  <div>
                    <label className={labelCls}>Cor do fundo</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={
                          /^#[0-9A-Fa-f]{6}$/.test(form.logo_chroma_color || '')
                            ? form.logo_chroma_color
                            : '#000000'
                        }
                        onChange={(e) => set('logo_chroma_color', e.target.value)}
                        className="h-9 w-12 cursor-pointer rounded-lg border border-neutral-700 bg-neutral-800 p-1"
                      />
                      <input
                        className={`${inputCls} w-28 font-mono`}
                        maxLength={7}
                        value={form.logo_chroma_color}
                        onChange={(e) => set('logo_chroma_color', e.target.value)}
                        placeholder="#000000"
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelCls}>
                      Tolerância: {Number(form.logo_chroma_tolerance || 0)}%
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Number(form.logo_chroma_tolerance || 0)}
                      onChange={(e) => set('logo_chroma_tolerance', e.target.value)}
                      className="h-9 w-full accent-[#D4AF37]"
                    />
                    <p className="mt-1 text-[11px] text-neutral-600">
                      Quanto maior, mais tons próximos da cor escolhida também ficam
                      transparentes.
                    </p>
                  </div>
                </div>
              </div>

              {/* Transparency gradient */}
              <div className="rounded-lg border border-neutral-800 bg-neutral-900/40 p-4">
                <label className="flex items-center gap-2 text-sm text-neutral-200">
                  <input
                    type="checkbox"
                    checked={form.logo_gradient_enabled === 'true'}
                    onChange={(e) =>
                      set('logo_gradient_enabled', e.target.checked ? 'true' : 'false')
                    }
                    className="h-4 w-4 accent-[#D4AF37]"
                  />
                  Aplicar gradiente de transparência
                </label>

                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelCls}>Tipo</label>
                    <select
                      className={inputCls}
                      value={form.logo_gradient_type || 'linear'}
                      onChange={(e) => set('logo_gradient_type', e.target.value)}
                    >
                      <option value="linear">Linear</option>
                      <option value="radial">Radial (do centro para as bordas)</option>
                    </select>
                  </div>

                  <div>
                    <label className={labelCls}>Direção (gradiente linear)</label>
                    <select
                      className={`${inputCls} disabled:opacity-40`}
                      value={form.logo_gradient_direction || 'to bottom'}
                      onChange={(e) => set('logo_gradient_direction', e.target.value)}
                      disabled={gradienteRadial}
                      title={
                        gradienteRadial
                          ? 'O gradiente radial não usa direção'
                          : 'Sentido do gradiente linear'
                      }
                    >
                      {LOGO_GRADIENT_DIRECTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={labelCls}>
                      Opacidade inicial: {Number(form.logo_gradient_start || 0)}%
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Number(form.logo_gradient_start || 0)}
                      onChange={(e) => set('logo_gradient_start', e.target.value)}
                      className="h-9 w-full accent-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className={labelCls}>
                      Opacidade final: {Number(form.logo_gradient_end || 0)}%
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Number(form.logo_gradient_end || 0)}
                      onChange={(e) => set('logo_gradient_end', e.target.value)}
                      className="h-9 w-full accent-[#D4AF37]"
                    />
                  </div>
                </div>

                <p className="mt-2 text-[11px] text-neutral-600">
                  O gradiente multiplica a transparência já existente da imagem: 100% mantém o
                  pixel como está e 0% deixa totalmente transparente.
                </p>
              </div>
            </Bloco>

            {/* SEO */}
            <Bloco icon={Search} titulo="SEO" descricao="Metadados usados por buscadores.">
              <div>
                <label className={labelCls}>
                  Meta description
                  <Contador atual={form.meta_description.length} max={300} />
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  className={inputCls}
                  value={form.meta_description}
                  onChange={(e) => set('meta_description', e.target.value)}
                />
              </div>
            </Bloco>
          </div>

          {/* PREVIEW */}
          <aside className="space-y-3 xl:sticky xl:top-24 xl:self-start">
            <h3 className="text-sm font-semibold text-neutral-200">Pré-visualização</h3>
            <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950">
              <div className="flex items-center gap-3 border-b border-neutral-800 bg-neutral-900 px-4 py-3">
                {logoPreview ? (
                  <BrandLogo
                    src={logoPreview}
                    alt=""
                    effect={efeitoLogo}
                    className="h-8 w-8 rounded object-contain"
                  />
                ) : (
                  /* wrapper */
                  <span className="grid h-8 w-8 place-items-center rounded bg-[#D4AF37] text-sm font-black text-black">
                    G
                  </span>
                )}
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-sm font-bold text-[#D4AF37]">
                    {form.site_name || 'Nome do site'}
                  </p>
                  <p className="truncate text-[10px] uppercase tracking-[0.25em] text-neutral-500">
                    {form.tagline || 'tagline'}
                  </p>
                </div>
              </div>

              <div className="px-4 py-4">
                <p className="text-base font-bold text-neutral-100">
                  {form.header_title || 'Título do cabeçalho'}
                </p>
                {form.header_subtitle && (
                  <p className="mt-1 text-xs text-neutral-400">{form.header_subtitle}</p>
                )}
                {form.header_text && (
                  <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
                    {form.header_text}
                  </p>
                )}
                {form.header_cta_label && (
                  /* wrapper */
                  <span className="mt-3 inline-block rounded-full bg-[#D4AF37] px-3 py-1 text-[10px] font-bold text-black">
                    {form.header_cta_label}
                  </span>
                )}
              </div>

              <div className="border-t border-neutral-800 px-4 py-3">
                <p className="text-[11px] text-neutral-500">
                  {form.footer_text || 'Texto do rodapé'}
                </p>
                <p className="mt-1 text-[10px] text-neutral-600">
                  {form.footer_copyright || '© Direitos autorais'}
                </p>
                {form.contact_email && (
                  <p className="mt-1 break-all text-[10px] text-neutral-600">{form.contact_email}</p>
                )}
                {form.contact_phone && (
                  <p className="mt-1 text-[10px] text-neutral-600">{form.contact_phone}</p>
                )}
                {form.contact_whatsapp && (
                  <p className="mt-1 text-[10px] text-neutral-600">
                    WhatsApp: {form.contact_whatsapp}
                  </p>
                )}
                {form.contact_hours && (
                  <p className="mt-1 text-[10px] text-neutral-600">{form.contact_hours}</p>
                )}
              </div>
            </div>

            <p className="text-[11px] text-neutral-600">
              A pré-visualização não grava nada; reflete os campos do formulário.
            </p>
          </aside>
        </form>
      )}
    </section>
  );
}