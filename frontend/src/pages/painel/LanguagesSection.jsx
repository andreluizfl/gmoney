import React, { useEffect, useMemo, useState } from 'react';
import {
  fetchLanguages, createLanguage, updateLanguage, deleteLanguage,
  fetchTranslateStatus, translateContent,
} from '../../lib/languagesApi';
import { fetchSiteLanguage, saveSiteLanguage } from '../../lib/regionsApi';
import { fetchProducts } from '../../lib/store';
import { request } from '../../lib/api';
import { dictionaryLocales, dictionarySummary, dictionarySample } from '../../lib/uiDictionaries';
import {
  inputCls, labelCls, btnGold, btnGhost, btnDanger, btnSection,
  Modal, SectionHeader, ErrorBox,
} from './ui';

const STATUS_OPTIONS = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'inativo', label: 'Inativo' },
  { value: 'todos', label: 'Ambos' },
];

const FLAGS = { pt: '🇧🇷', en: '🇺🇸', es: '🇪🇸' };

function languageFlag(code) {
  return FLAGS[String(code || '').toLowerCase()] || '🌐';
}

function languageName(code, uiLocale = 'pt-BR') {
  try {
    const display = new Intl.DisplayNames([uiLocale], { type: 'language' });
    const name = display.of(code);
    if (!name) return code;
    return name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    return code;
  }
}

const EMPTY_FORM = {
  code: '',
  name: '',
  native_name: '',
  gettext_locale: '',
  provider_code: '',
  fallback: '',
  is_active: true,
  position: 0,
};

/* --------------------------- language picker --------------------------- */

function LanguagePicker({ registered, onPick, onClose }) {
  const shipped = dictionaryLocales();
  const [manual, setManual] = useState('');

  return (
    <Modal title="Adicionar idioma" onClose={onClose} wide>
      <div className="space-y-3">
        <p className="text-xs text-neutral-500">
          Cada idioma carrega o dicionário de interface embutido no site (arquivo imutável). Escolha
          um dos disponíveis:
        </p>

        <div className="rounded-lg border border-neutral-800">
          {shipped.map((item) => {
            const taken = registered.includes(item.code);
            return (
              <button
                key={item.file}
                type="button"
                disabled={taken}
                onClick={() => onPick(item.code, item.file)}
                className={`flex w-full items-center justify-between gap-3 border-b border-neutral-900 px-3 py-2 text-left text-sm transition ${
                  taken
                    ? 'cursor-not-allowed text-neutral-600'
                    : 'text-neutral-200 hover:bg-neutral-800'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span aria-hidden="true">{languageFlag(item.code)}</span>
                  {languageName(item.code)}
                  <span className="font-mono text-[11px] text-neutral-500">{item.file}</span>
                </span>
                <span className="shrink-0 text-[11px] text-neutral-500">
                  {taken ? 'já cadastrado' : `${item.keys} chaves`}
                </span>
              </button>
            );
          })}
        </div>

        <div className="rounded-lg border border-neutral-800 bg-neutral-900/60 p-3">
          <p className="text-[11px] uppercase tracking-wide text-neutral-500">
            Outro idioma (sem dicionário embutido)
          </p>
          <div className="mt-2 flex items-end gap-2">
            <div className="w-40">
              <label className={labelCls}>Código ISO 639-1</label>
              <input
                className={inputCls}
                value={manual}
                onChange={(event) => setManual(event.target.value.toLowerCase())}
                placeholder="fr"
                maxLength={10}
              />
            </div>
            <button
              type="button"
              className={btnGold}
              disabled={!manual.trim() || registered.includes(manual.trim())}
              onClick={() => onPick(manual.trim(), '')}
            >
              Usar este código
            </button>
          </div>
          <p className="mt-2 text-[11px] text-neutral-500">
            Sem dicionário, a interface usa pt-BR; o conteúdo pode ser traduzido pelas APIs
            gratuitas.
          </p>
        </div>

        <div className="flex justify-end">
          <button type="button" onClick={onClose} className={btnGhost}>
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------- form ------------------------------- */

function LanguageForm({
  form, setForm, languages, saving, error, isNew, onSave, onCancel, translateStatus,
}) {
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const summary = dictionarySummary(form.code);
  const sample = summary.available ? dictionarySample(form.code, 5) : [];

  return (
    <div className="mt-4 space-y-4 rounded-lg border border-neutral-800 bg-neutral-900/60 p-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={labelCls}>Código (ISO 639-1)</label>
          <input className={inputCls} value={form.code} disabled />
        </div>
        <div>
          <label className={labelCls}>Nome</label>
          <input
            className={inputCls}
            value={form.name}
            onChange={(event) => set('name', event.target.value)}
          />
        </div>
        <div>
          <label className={labelCls}>Nome nativo</label>
          <input
            className={inputCls}
            value={form.native_name}
            onChange={(event) => set('native_name', event.target.value)}
          />
        </div>
        <div>
          <label className={labelCls}>Locale gettext</label>
          <input
            className={inputCls}
            value={form.gettext_locale}
            onChange={(event) => set('gettext_locale', event.target.value)}
            placeholder="pt_BR"
          />
        </div>
        <div>
          <label className={labelCls}>Código na API de tradução</label>
          <input
            className={inputCls}
            value={form.provider_code}
            onChange={(event) => set('provider_code', event.target.value)}
            placeholder="pt"
          />
        </div>
        <div>
          <label className={labelCls}>Fallback</label>
          <select
            className={inputCls}
            value={form.fallback || ''}
            onChange={(event) => set('fallback', event.target.value)}
          >
            <option value="">Nenhum</option>
            {languages
              .filter((item) => item.code !== form.code)
              .map((item) => (
                <option key={item.code} value={item.code}>
                  {item.native_name || item.name}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Posição</label>
          <input
            type="number"
            className={inputCls}
            value={form.position}
            onChange={(event) => set('position', Number(event.target.value) || 0)}
          />
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-sm text-neutral-200">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#D4AF37]"
              checked={Boolean(form.is_active)}
              onChange={(event) => set('is_active', event.target.checked)}
            />
            Ativo no site
          </label>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-3">
          <p className="text-[11px] uppercase tracking-wide text-neutral-500">
            Dicionário de interface (imutável)
          </p>
          {summary.available ? (
            <>
              <p className="mt-1 text-sm text-neutral-200">
                {summary.file}.json · {summary.keys} chaves
              </p>
              <ul className="mt-2 space-y-0.5 text-[11px] text-neutral-500">
                {sample.map((item) => (
                  <li key={item.key}>
                    <span className="font-mono">{item.key}</span> — {item.text}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-1 text-xs text-yellow-500/80">
              Nenhum dicionário embutido para "{form.code}". A interface usará pt-BR; o conteúdo
              pode ser traduzido pelas APIs gratuitas.
            </p>
          )}
        </div>

        <div className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-3">
          <p className="text-[11px] uppercase tracking-wide text-neutral-500">
            Tradução de conteúdo (APIs gratuitas)
          </p>
          {translateStatus ? (
            <>
              <ul className="mt-2 space-y-0.5 text-[11px] text-neutral-400">
                {(translateStatus.providers || []).map((provider) => (
                  <li key={provider.name} className="flex items-center justify-between gap-2">
                    <span>{provider.label}</span>
                    <span className={provider.configured ? 'text-green-400' : 'text-neutral-600'}>
                      {provider.configured ? 'disponível' : 'não configurado'}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-neutral-500">
                Traduz anúncios e artigos publicados em pt-BR para este idioma.
              </p>
            </>
          ) : (
            <p className="mt-1 text-xs text-neutral-500">Verificando provedores...</p>
          )}
        </div>
      </div>

      <ErrorBox error={error} />

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancelar
        </button>
        <button type="button" onClick={onSave} disabled={saving} className={btnGold}>
          {saving ? 'Salvando...' : isNew ? 'Cadastrar idioma' : 'Salvar alterações'}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------- section ------------------------------- */

export default function LanguagesSection() {
  const [languages, setLanguages] = useState([]);
  const [siteDefault, setSiteDefault] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');

  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const [translateStatus, setTranslateStatus] = useState(null);

  /* Content translation card */
  const [contentKind, setContentKind] = useState('product');
  const [contentItems, setContentItems] = useState([]);
  const [contentId, setContentId] = useState('');
  const [contentTarget, setContentTarget] = useState('');
  const [contentBusy, setContentBusy] = useState(false);
  const [contentResult, setContentResult] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const [rows, site] = await Promise.all([fetchLanguages(), fetchSiteLanguage()]);
      setLanguages(Array.isArray(rows) ? rows : rows?.results || []);
      setSiteDefault(site?.default_language || '');
      setError(null);
    } catch (err) {
      setError(err?.message || 'Não foi possível carregar os idiomas.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    fetchTranslateStatus()
      .then(setTranslateStatus)
      .catch(() => setTranslateStatus(null));
  }, []);

  useEffect(() => {
    let alive = true;
    setContentItems([]);
    setContentId('');
    const loadItems =
      contentKind === 'product'
        ? fetchProducts().then((list) =>
            (Array.isArray(list) ? list : list?.results || []).map((item) => ({
              id: item.id,
              label: item.nome || item.name || String(item.id),
            }))
          )
        : request('/articles/').then((list) =>
            (Array.isArray(list) ? list : list?.results || []).map((item) => ({
              id: item.id,
              label: item.title || item.slug || String(item.id),
            }))
          );
    loadItems
      .then((items) => {
        if (alive) setContentItems(items);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [contentKind]);

  function flash(text) {
    setMessage(text);
    window.setTimeout(() => setMessage(''), 3000);
  }

  const visible = useMemo(() => {
    let list = languages;
    if (statusFilter === 'ativo') list = list.filter((row) => row.is_active !== false);
    if (statusFilter === 'inativo') list = list.filter((row) => row.is_active === false);
    const term = search.trim().toLowerCase();
    if (term) {
      list = list.filter((row) =>
        [row.name, row.native_name, row.code].join(' ').toLowerCase().includes(term)
      );
    }
    return list;
  }, [languages, search, statusFilter]);

  const hasFilter = Boolean(search.trim()) || statusFilter !== 'todos';

  function clearFilters() {
    setSearch('');
    setStatusFilter('todos');
  }

  const targets = languages.filter((item) => item.is_active !== false && item.code !== 'pt');

  function pickLanguage(code, file) {
    setPicking(false);
    setFormError(null);
    const summary = dictionarySummary(code);
    setForm({
      ...EMPTY_FORM,
      code,
      name: languageName(code, 'pt-BR'),
      native_name: languageName(code, code),
      gettext_locale: (file || summary.file || code).replace('-', '_'),
      provider_code: code,
      fallback: siteDefault && siteDefault !== code ? siteDefault : '',
      is_active: true,
      position: languages.length,
    });
    setIsNew(true);
  }

  function editLanguage(row) {
    setFormError(null);
    setIsNew(false);
    setForm({ ...EMPTY_FORM, ...row, fallback: row.fallback || '' });
  }

  async function save() {
    if (!form) return;
    if (!String(form.code || '').trim()) {
      setFormError('Informe o código do idioma.');
      return;
    }
    if (!String(form.name || '').trim()) {
      setFormError('Informe o nome do idioma.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        code: form.code,
        name: String(form.name).trim(),
        native_name: String(form.native_name || '').trim(),
        gettext_locale: String(form.gettext_locale || '').trim(),
        provider_code: String(form.provider_code || '').trim(),
        fallback: form.fallback || null,
        is_active: Boolean(form.is_active),
        position: Number(form.position) || 0,
      };
      if (isNew) await createLanguage(payload);
      else await updateLanguage(form.code, payload);
      flash(isNew ? 'Idioma cadastrado.' : 'Idioma atualizado.');
      setForm(null);
      await load();
    } catch (err) {
      setFormError(err?.message || 'Não foi possível salvar o idioma.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await deleteLanguage(deleting.code);
      setDeleting(null);
      flash('Idioma excluído.');
      await load();
    } catch (err) {
      setError(err?.message || 'Não foi possível excluir o idioma.');
      setDeleting(null);
    }
  }

  async function setAsDefault(code) {
    try {
      await saveSiteLanguage(code);
      flash('Idioma padrão do site atualizado.');
      await load();
    } catch (err) {
      setError(err?.message || 'Não foi possível definir o idioma padrão.');
    }
  }

  async function seedPortuguese() {
    try {
      await createLanguage({
        code: 'pt',
        name: 'Português',
        native_name: 'Português',
        gettext_locale: 'pt_BR',
        provider_code: 'pt',
        fallback: null,
        is_active: true,
        position: 0,
      });
      await saveSiteLanguage('pt');
      flash('Português (pt-BR) cadastrado como padrão do site.');
      await load();
    } catch (err) {
      setError(err?.message || 'Não foi possível cadastrar o idioma padrão.');
    }
  }

  async function runTranslate() {
    if (!contentId || !contentTarget) return;
    setContentBusy(true);
    setContentResult(null);
    try {
      const result = await translateContent({
        kind: contentKind,
        id: contentId,
        target: contentTarget,
      });
      setContentResult(result);
    } catch (err) {
      setContentResult({ error: err?.message || 'Falha ao traduzir o conteúdo.' });
    } finally {
      setContentBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <SectionHeader
        title="Idiomas"
        subtitle={
          hasFilter
            ? `${visible.length} de ${languages.length} idioma(s)`
            : `${languages.length} idioma(s) — em ordem alfabética`
        }
        action={
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar idioma..."
              className="w-44 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setPicking(true);
              }}
              className={btnGold}
            >
              + Adicionar idioma
            </button>
          </div>
        }
      />

      {/* FILTROS */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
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
                name="filter-language-status"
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
            onClick={clearFilters}
            className="shrink-0 text-xs text-neutral-400 underline underline-offset-4 transition hover:text-[#D4AF37]"
          >
            Limpar filtros
          </button>
        )}
      </div>

      {message && <p className="text-xs text-green-400">{message}</p>}
      <ErrorBox error={error} />

      {loading ? (
        <p className="text-sm text-neutral-500">Carregando idiomas...</p>
      ) : languages.length === 0 ? (
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-5 text-center">
          <p className="text-sm text-neutral-400">
            Nenhum idioma cadastrado. O site assume português (pt-BR) como padrão.
          </p>
          <button type="button" onClick={seedPortuguese} className={`${btnGold} mt-3`}>
            Cadastrar Português (pt-BR)
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-4 pr-3">Idioma</th>
                <th className="py-2 pr-3">Locale gettext</th>
                <th className="py-2 pr-3">Fallback</th>
                <th className="py-2 pr-3">Dicionário de interface</th>
                <th className="py-2 pr-3">Padrão</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const summary = dictionarySummary(row.code);
                return (
                  <tr key={row.code} className="border-b border-neutral-900 hover:bg-neutral-900/40">
                    <td className="py-3 pl-4 pr-3">
                      <div className="flex items-center gap-2">
                        <span aria-hidden="true">{languageFlag(row.code)}</span>
                        <div>
                          <p className="font-medium text-neutral-100">
                            {row.native_name || row.name}
                          </p>
                          <p className="font-mono text-[11px] text-neutral-500">{row.code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-neutral-400">
                      {row.gettext_locale || '—'}
                    </td>
                    <td className="py-3 pr-3 text-neutral-300">{row.fallback || '—'}</td>
                    <td className="py-3 pr-3 text-neutral-400">
                      {summary.available ? `${summary.file}.json · ${summary.keys}` : '—'}
                    </td>
                    <td className="py-3 pr-3">
                      {row.is_default ? (
                        <span className="inline-block rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2 py-0.5 text-[11px] text-[#D4AF37]">
                          padrão do site
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAsDefault(row.code)}
                          className="text-[11px] text-neutral-400 underline underline-offset-4 hover:text-[#D4AF37]"
                        >
                          definir padrão
                        </button>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[11px] ${
                          row.is_active === false
                            ? 'border-neutral-700 bg-neutral-900 text-neutral-400'
                            : 'border-green-800 bg-green-950/40 text-green-300'
                        }`}
                      >
                        {row.is_active === false ? 'Inativo' : 'Ativo'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => editLanguage(row)}
                        className="mr-3 text-xs text-[#D4AF37] hover:text-[#e6c352]"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(row)}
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
                  <td colSpan={7} className="py-6 text-center text-neutral-500">
                    Nenhum idioma encontrado com os filtros aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <LanguageForm
          form={form}
          setForm={setForm}
          languages={languages}
          saving={saving}
          error={formError}
          isNew={isNew}
          translateStatus={translateStatus}
          onSave={save}
          onCancel={() => {
            setForm(null);
            setFormError(null);
          }}
        />
      )}

      {picking && (
        <LanguagePicker
          registered={languages.map((row) => row.code)}
          onPick={pickLanguage}
          onClose={() => setPicking(false)}
        />
      )}

      {deleting && (
        <Modal title="Excluir idioma" onClose={() => setDeleting(null)}>
          <div className="space-y-4">
            <p className="text-sm text-neutral-200">
              Excluir <strong className="text-white">{deleting.native_name || deleting.name}</strong>?
              Se houver traduções, regiões ou for o padrão do site, a exclusão é recusada — desative
              em vez disso.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleting(null)} className={btnGhost}>
                Cancelar
              </button>
              <button type="button" onClick={confirmDelete} className={btnDanger}>
                Excluir idioma
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* TRADUÇÃO DE CONTEÚDO */}
      <div className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-5">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-white">Tradução de conteúdo</h3>
          <p className="text-[11px] text-neutral-500">
            Traduz um anúncio ou artigo publicado em pt-BR para um dos idiomas cadastrados, usando
            as APIs gratuitas. O texto original não é alterado.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelCls}>Tipo</label>
            <select
              className={inputCls}
              value={contentKind}
              onChange={(event) => setContentKind(event.target.value)}
            >
              <option value="product">Produto</option>
              <option value="article">Artigo</option>
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className={labelCls}>Conteúdo</label>
            <select
              className={inputCls}
              value={contentId}
              onChange={(event) => setContentId(event.target.value)}
            >
              <option value="">Selecione</option>
              {contentItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Idioma de destino</label>
            <select
              className={inputCls}
              value={contentTarget}
              onChange={(event) => setContentTarget(event.target.value)}
            >
              <option value="">Selecione</option>
              {targets.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.native_name || item.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={runTranslate}
            disabled={contentBusy || !contentId || !contentTarget}
            className={btnGold}
          >
            {contentBusy ? 'Traduzindo...' : 'Traduzir conteúdo'}
          </button>
          {contentResult && !contentResult.error && (
            <p className="text-xs text-green-400">
              {contentResult.translated?.length || 0} campo(s) traduzido(s)
              {contentResult.skipped?.length
                ? ` · ${contentResult.skipped.length} já traduzido(s)`
                : ''}
              {contentResult.errors?.length ? ` · ${contentResult.errors.length} falha(s)` : ''}
            </p>
          )}
          {contentResult?.error && <p className="text-xs text-red-400">{contentResult.error}</p>}
        </div>
      </div>
    </section>
  );
}