import React, { useMemo, useState } from 'react';
import { useAsync } from '../../lib/hooks';
import { request } from '../../lib/api';
import {
  fetchStores, createStore, updateStore, deleteStore, mediaUrl,
} from '../../lib/store';
import {
  inputCls, labelCls, btnGold, btnGhost, btnDanger, Modal, SectionHeader, ErrorBox,
} from './ui';
import { ConfirmDialog } from './dialogs';
import { Toast } from './toast';

const VAZIO = {
  slug: null,
  name: '',
  slugInput: '',
  logoAtual: '',
  logoArquivo: null,
  logoRemover: false,
  website_url: '',
  url_pattern: '',
  auto_match_enabled: true,
  enforce_url_match: true,
  position: 0,
  is_active: true,
  domains: [],
};

const STATUS_OPTIONS = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'inativo', label: 'Inativo' },
  { value: 'todos', label: 'Ambos' },
];

/* Mensagem legível para o pop-up: inclui o status HTTP quando existir. */
function mensagemDeErro(erro) {
  if (!erro) return '';
  const base = erro.message || String(erro);
  return erro.status ? `${base} (HTTP ${erro.status})` : base;
}

export default function StoresSection() {
  const { data, loading, error, reload } = useAsync(() => fetchStores(), []);
  const lojas = data || [];

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [formAberto, setFormAberto] = useState(false);
  const [form, setForm] = useState(VAZIO);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState(null);
  const [toast, setToast] = useState(null);
  const [dominiosIniciais, setDominiosIniciais] = useState('[]');
  const [teste, setTeste] = useState({ url: '', result: null, error: null, loading: false });

  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState(null);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  function flash(texto) {
    setMsg(texto);
    setTimeout(() => setMsg(''), 3000);
  }

  /* Ordem alfabética pelo nome da loja (não há posição manual na lista). */
  const ordenadas = useMemo(
    () =>
      [...lojas].sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR')
      ),
    [lojas]
  );

  const filtradas = useMemo(() => {
    let base = ordenadas;

    if (statusFilter === 'ativo') base = base.filter((s) => s.is_active !== false);
    if (statusFilter === 'inativo') base = base.filter((s) => s.is_active === false);

    const termo = search.trim().toLowerCase();
    if (termo) base = base.filter((s) => String(s.name || '').toLowerCase().includes(termo));

    return base;
  }, [ordenadas, statusFilter, search]);

  const hasFilter = statusFilter !== 'todos' || Boolean(search.trim());

  function limparFiltros() {
    setSearch('');
    setStatusFilter('todos');
  }

  const logoPreview = useMemo(() => {
    if (form.logoArquivo) return URL.createObjectURL(form.logoArquivo);
    if (form.logoRemover) return '';
    return form.logoAtual ? mediaUrl(form.logoAtual) : '';
  }, [form.logoArquivo, form.logoRemover, form.logoAtual]);

  /* ------------------------------ domínios ------------------------------ */

  function addDominio() {
    setForm((f) => ({
      ...f,
      domains: [...f.domains, { domain: '', is_primary: f.domains.length === 0 }],
    }));
  }

  function setDominio(i, value) {
    setForm((f) => ({
      ...f,
      domains: f.domains.map((d, idx) => (idx === i ? { ...d, domain: value } : d)),
    }));
  }

  function marcarPrincipal(i) {
    setForm((f) => ({
      ...f,
      domains: f.domains.map((d, idx) => ({ ...d, is_primary: idx === i })),
    }));
  }

  function removerDominio(i) {
    setForm((f) => {
      const rest = f.domains.filter((_, idx) => idx !== i).map((d) => ({ ...d }));
      if (rest.length && !rest.some((d) => d.is_primary)) rest[0].is_primary = true;
      return { ...f, domains: rest };
    });
  }

  /* ------------------------------ abrir/fechar ------------------------------ */

  function abrirNova() {
    setErr(null);
    setTeste({ url: '', result: null, error: null, loading: false });
    setForm({ ...VAZIO, position: lojas.length + 1 });
    setDominiosIniciais('[]');
    setFormAberto(true);
  }

  function abrirEdicao(store) {
    setErr(null);
    setTeste({ url: '', result: null, error: null, loading: false });
    const dominios = (store.domains || []).map((d) => ({
      domain: d.domain || '',
      is_primary: Boolean(d.is_primary),
    }));
    setForm({
      slug: store.slug,
      name: store.name || '',
      slugInput: store.slug || '',
      logoAtual: store.logo || '',
      logoArquivo: null,
      logoRemover: false,
      website_url: store.website_url || '',
      url_pattern: store.url_pattern || '',
      auto_match_enabled: store.auto_match_enabled !== false,
      enforce_url_match: store.enforce_url_match !== false,
      position: store.position || 0,
      is_active: store.is_active !== false,
      domains: dominios,
    });
    setDominiosIniciais(JSON.stringify(dominios.map((d) => ({ domain: d.domain.trim(), is_primary: Boolean(d.is_primary) })).filter((d) => d.domain)));
    setFormAberto(true);
  }

  /* Fecha só a janela: o erro inline some, o pop-up continua na tela. */
  function fecharForm() {
    setFormAberto(false);
    setForm(VAZIO);
    setErr(null);
  }

  /* ------------------------------ ações ------------------------------ */

  async function submit(e) {
    e.preventDefault();
    setErr(null);

    if (!form.name.trim()) {
      const texto = 'Informe o nome da loja.';
      setErr(texto);
      setToast({ tone: 'error', title: 'Não foi possível salvar a loja', message: texto });
      return;
    }

    const domains = form.domains
      .map((d) => ({ domain: d.domain.trim(), is_primary: Boolean(d.is_primary) }))
      .filter((d) => d.domain);

    if (domains.filter((d) => d.is_primary).length > 1) {
      const texto = 'Escolha apenas um domínio principal.';
      setErr(texto);
      setToast({ tone: 'error', title: 'Não foi possível salvar a loja', message: texto });
      return;
    }

    const ehNova = !form.slug;
    const domainsMudaram = JSON.stringify(domains) !== dominiosIniciais;

    const payload = {
      name: form.name.trim(),
      website_url: form.website_url.trim(),
      url_pattern: form.url_pattern.trim(),
      auto_match_enabled: Boolean(form.auto_match_enabled),
      enforce_url_match: Boolean(form.enforce_url_match),
      position: Number(form.position) || 0,
      is_active: Boolean(form.is_active),
    };

    // Domínios só vão no PATCH quando mudaram: alternar "Ativa" não pode
    // revalidar/reescrever a lista de domínios da loja.
    if (ehNova || domainsMudaram) payload.domains = domains;

    const slugInput = form.slugInput.trim();
    if (slugInput && slugInput !== form.slug) payload.slug = slugInput;

    try {
      const salvo = ehNova
        ? await createStore(payload)
        : await updateStore(form.slug, payload);

      const slugFinal = salvo?.slug || form.slug || slugInput;

      // O logo vai em requisição separada: multipart não combina com o
      // serializer aninhado de domains, então o arquivo é enviado sozinho.
      if (form.logoArquivo) {
        const fd = new FormData();
        fd.append('logo', form.logoArquivo);
        await updateStore(slugFinal, fd);
      } else if (form.logoRemover && form.logoAtual) {
        await updateStore(slugFinal, { logo: null });
      }

      setToast({
        tone: 'success',
        title: ehNova ? 'Loja criada.' : 'Loja atualizada.',
        message: form.is_active ? undefined : 'A loja está inativa: não aparece no site.',
      });
      fecharForm();
      reload();
    } catch (e2) {
      // Fica no formulário E no pop-up (que sobrevive ao fechamento da janela).
      setErr(e2);
      setToast({
        tone: 'error',
        title: ehNova ? 'Não foi possível criar a loja' : 'Não foi possível salvar a loja',
        message: mensagemDeErro(e2),
      });
    }
  }

  function pedirExclusao(store) {
    setErr(null);
    setDeleteErr(null);
    setDeleting(store);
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
      await deleteStore(deleting.slug);
      setDeleting(null);
      flash('Loja excluída.');
      reload();
    } catch (e2) {
      setDeleteErr(e2);
    } finally {
      setDeleteBusy(false);
    }
  }

  async function testarUrl() {
    const url = teste.url.trim();
    if (!url) return;
    setTeste((t) => ({ ...t, loading: true, result: null, error: null }));
    try {
      const res = await request('/stores/resolve/', { params: { url } });
      setTeste((t) => ({ ...t, loading: false, result: res }));
    } catch (e2) {
      setTeste((t) => ({ ...t, loading: false, error: e2 }));
    }
  }

  /* ------------------------------ render ------------------------------ */

  return (
    <section className="space-y-5">
      <SectionHeader
        title="Lojas de afiliado"
        subtitle={
          hasFilter
            ? `${filtradas.length} de ${lojas.length} loja(s)`
            : `${lojas.length} loja(s) cadastrada(s) — em ordem alfabética`
        }
        action={
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar loja..."
              className={inputCls}
            />
            <button onClick={abrirNova} className={btnGold}>
              + Nova loja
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
                name="filter-store-status"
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
      <ErrorBox error={err} />
      <ErrorBox error={error} />

      <p className="text-xs text-neutral-500">
        A loja agrupa o domínio e, opcionalmente, um padrão de URL para reconhecer links de
        afiliado automaticamente ao cadastrar um produto.
      </p>

      {loading ? (
        <p className="text-sm text-neutral-500">Carregando lojas...</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-4 pr-3">Loja</th>
                <th className="py-2 pr-3">Domínios</th>
                <th className="py-2 pr-3">Padrão de URL</th>
                <th className="py-2 pr-3">Casamento</th>
                <th className="py-2 pr-3">Posição</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((store) => (
                <tr key={store.id} className="border-b border-neutral-900 align-top">
                  <td className="py-2.5 pl-4 pr-3">
                    <p className="font-medium text-neutral-100">{store.name}</p>
                    <p className="font-mono text-[11px] text-neutral-500">{store.slug}</p>
                  </td>

                  <td className="py-2.5 pr-3">
                    {(store.domains || []).length > 0 ? (
                      <div className="flex flex-col gap-1">
                        {(store.domains || []).map((d) => (
                          <span
                            key={d.id || d.domain}
                            className="inline-flex items-center gap-2 text-xs text-neutral-300"
                          >
                            {d.domain}
                            {d.is_primary && (
                              <span className="rounded border border-[#D4AF37]/40 px-1 text-[10px] uppercase text-[#D4AF37]">
                                principal
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-600">—</span>
                    )}
                  </td>

                  <td className="max-w-[220px] break-all py-2.5 pr-3 font-mono text-[11px] text-neutral-500">
                    {store.url_pattern || '—'}
                  </td>

                  <td className="py-2.5 pr-3">
                    <span className="rounded-lg border border-neutral-800 px-2 py-0.5 text-[11px] text-neutral-300">
                      {store.auto_match_enabled !== false ? 'Automático' : 'Manual'}
                    </span>
                    {store.enforce_url_match !== false && (
                      <span className="ml-1 rounded-lg border border-neutral-800 px-2 py-0.5 text-[11px] text-neutral-500">
                        exige domínio/regex
                      </span>
                    )}
                  </td>

                  <td className="py-2.5 pr-3 text-neutral-400">{store.position ?? 0}</td>

                  <td className="py-2.5 pr-3">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] ${
                        store.is_active === false
                          ? 'border-neutral-700 bg-neutral-900 text-neutral-400'
                          : 'border-green-800 bg-green-950/40 text-green-300'
                      }`}
                    >
                      {store.is_active === false ? 'Inativa' : 'Ativa'}
                    </span>
                  </td>

                  <td className="whitespace-nowrap py-2.5 pr-4 text-right">
                    <button
                      onClick={() => abrirEdicao(store)}
                      className="mr-3 text-xs text-[#D4AF37] hover:text-[#e6c352]"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => pedirExclusao(store)}
                      className="text-xs text-red-400 hover:text-red-300"
                    >
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}

              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-neutral-500">
                    {lojas.length === 0
                      ? 'Nenhuma loja cadastrada. Comece com uma, como "Amazon".'
                      : 'Nenhuma loja encontrada com os filtros aplicados.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {formAberto && (
        <Modal
          title={form.slug ? 'Editar loja' : 'Nova loja de afiliado'}
          onClose={fecharForm}
          wide
        >
          <form onSubmit={submit} className="space-y-4">
            <ErrorBox error={err} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Nome *</label>
                <input
                  className={inputCls}
                  value={form.name}
                  onChange={(e) => set('name', e.target.value)}
                  placeholder="Ex.: Amazon"
                />
              </div>
              <div>
                <label className={labelCls}>Slug (opcional)</label>
                <input
                  className={inputCls}
                  value={form.slugInput}
                  onChange={(e) => set('slugInput', e.target.value)}
                  placeholder="gerado automaticamente"
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Site</label>
              <input
                className={inputCls}
                value={form.website_url}
                onChange={(e) => set('website_url', e.target.value)}
                placeholder="https://www.amazon.com.br"
              />
              <p className="mt-1 text-[11px] text-neutral-600">
                O domínio do site é cadastrado automaticamente como principal, se a lista abaixo
                estiver vazia.
              </p>
            </div>

            {/* LOGO */}
            <div className="rounded-lg border border-neutral-800 p-3">
              <label className={labelCls}>Logo</label>
              <div className="flex items-center gap-3">
                <div className="h-20 w-32 shrink-0 overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
                  {logoPreview ? (
                    <img src={logoPreview} alt="Logo" className="h-full w-full object-contain" />
                  ) : (
                    <span className="grid h-full w-full place-items-center text-[10px] uppercase text-neutral-600">
                      sem logo
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setForm((f) => ({
                        ...f,
                        logoArquivo: file,
                        logoRemover: false,
                      }));
                    }}
                    className="text-xs text-neutral-400"
                  />
                  {(form.logoAtual || form.logoArquivo) && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({ ...f, logoArquivo: null, logoRemover: true }))
                      }
                      className="w-fit rounded-lg border border-red-900 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/60"
                    >
                      Remover logo
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* DOMÍNIOS */}
            <div className="space-y-2 rounded-lg border border-neutral-800 p-3">
              <div className="flex items-center justify-between">
                <label className={labelCls}>Domínios da loja</label>
                <button
                  type="button"
                  onClick={addDominio}
                  className="text-xs text-[#D4AF37] hover:text-[#e6c352]"
                >
                  + Adicionar domínio
                </button>
              </div>

              {form.domains.length === 0 && (
                <p className="text-[11px] text-neutral-600">
                  Sem domínio cadastrado. O domínio do site acima vira o principal ao salvar.
                </p>
              )}

              <div className="space-y-2">
                {form.domains.map((d, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <input
                      className={`${inputCls} flex-1`}
                      value={d.domain}
                      onChange={(e) => setDominio(i, e.target.value)}
                      placeholder="amazon.com.br"
                    />
                    <label className="flex items-center gap-1.5 text-xs text-neutral-400">
                      <input
                        type="radio"
                        name="dominio-principal"
                        checked={Boolean(d.is_primary)}
                        onChange={() => marcarPrincipal(i)}
                        className="h-3.5 w-3.5 accent-[#D4AF37]"
                      />
                      principal
                    </label>
                    <button type="button" onClick={() => removerDominio(i)} className={btnDanger}>
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className={labelCls}>Padrão de URL (regex, opcional)</label>
              <input
                className={inputCls}
                value={form.url_pattern}
                onChange={(e) => set('url_pattern', e.target.value)}
                placeholder="^https://www\.amazon\.com\.br/.*/dp/"
              />
              <p className="mt-1 text-[11px] text-neutral-600">
                Aplicado à URL do link de afiliado. Deixe vazio para casar apenas por domínio.
              </p>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-neutral-300">
                <input
                  type="checkbox"
                  checked={form.auto_match_enabled}
                  onChange={(e) => set('auto_match_enabled', e.target.checked)}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
                Reconhecer a loja automaticamente pela URL do link
              </label>
              <label className="flex items-center gap-2 text-sm text-neutral-300">
                <input
                  type="checkbox"
                  checked={form.enforce_url_match}
                  onChange={(e) => set('enforce_url_match', e.target.checked)}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
                Recusar links cuja URL não caia no domínio/regex desta loja
              </label>
            </div>

            {/* TESTE DE URL */}
            <div className="rounded-lg border border-neutral-800 p-3">
              <label className={labelCls}>Testar um link de afiliado</label>
              <div className="flex gap-2">
                <input
                  className={inputCls}
                  value={teste.url}
                  onChange={(e) => setTeste((t) => ({ ...t, url: e.target.value }))}
                  placeholder="https://www.amazon.com.br/dp/B0XXXX"
                />
                <button
                  type="button"
                  onClick={testarUrl}
                  disabled={teste.loading}
                  className={`${btnGhost} shrink-0`}
                >
                  {teste.loading ? 'Testando...' : 'Testar'}
                </button>
              </div>
              {teste.result && (
                <p className="mt-2 text-[11px] text-neutral-400">
                  {teste.result.matched ? (
                    <>
                      Reconhecida como{' '}
                      <strong className="text-[#D4AF37]">{teste.result.store?.name}</strong> via{' '}
                      {teste.result.matched_by} ({teste.result.matched_value}).
                    </>
                  ) : (
                    <>Nenhuma loja reconhecida para o host {teste.result.host || '—'}.</>
                  )}
                </p>
              )}
              <ErrorBox error={teste.error} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Posição</label>
                <input
                  type="number"
                  className={inputCls}
                  value={form.position}
                  onChange={(e) => set('position', e.target.value)}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-neutral-300">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => set('is_active', e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              Ativa (visível no site)
            </label>

            <div className="flex gap-3 pt-1">
              <button type="submit" className={btnGold}>
                {form.slug ? 'Salvar alterações' : 'Criar loja'}
              </button>
              <button type="button" onClick={fecharForm} className={btnGhost}>
                Cancelar
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="Excluir loja"
          message={
            <>
              Tem certeza que deseja excluir a loja{' '}
              <strong className="text-white">{deleting.name}</strong>?
            </>
          }
          detail="Esta ação não pode ser desfeita. Lojas com links de afiliado vinculados são protegidas pelo backend e não podem ser excluídas."
          confirmLabel="Excluir loja"
          busyLabel="Excluindo..."
          busy={deleteBusy}
          error={deleteErr}
          onCancel={cancelarExclusao}
          onConfirm={confirmarExclusao}
        />
      )}

      {/* POP-UP DE RESULTADO: fica na tela mesmo depois de fechar a janela */}
      {toast && (
        <Toast
          tone={toast.tone}
          title={toast.title}
          message={toast.message}
          autoCloseMs={toast.tone === 'success' ? 4000 : 0}
          onClose={() => setToast(null)}
        />
      )}
    </section>
  );
}