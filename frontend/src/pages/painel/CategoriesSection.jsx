import React, { useMemo, useState } from 'react';
import { useAsync } from '../../lib/hooks';
import {
  fetchCategories, fetchProducts, createCategory, updateCategory, deleteCategory,
} from '../../lib/store';
import {
  inputCls, labelCls, btnGold, btnGhost, Modal, SectionHeader, ErrorBox,
} from './ui';
import { ConfirmDialog } from './dialogs';

const VAZIO = {
  slug: null,
  name: '',
  slugInput: '',
  kind: 'grupo',
  parent: '',
  icon: '',
  description: '',
  position: 0,
  is_active: true,
};

const STATUS_OPTIONS = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'inativo', label: 'Inativo' },
  { value: 'todos', label: 'Ambos' },
];

/* ------------------------------- árvore ------------------------------- */

/* Ordem alfabética crescente pelo nome — a lista é uma árvore, então cada
   nível é ordenado pelo nome. */
function ordenar(a, b) {
  return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
}

// Monta a árvore a partir da lista plana devolvida por /api/categories/.
// Cada item traz `parent` (slug). Pai inexistente vira raiz, para não sumir da tela.
function montarArvore(lista) {
  const slugs = new Set(lista.map((c) => c.slug));
  const filhos = new Map();
  const raizes = [];

  lista.forEach((c) => {
    const pai = c.parent && slugs.has(c.parent) ? c.parent : null;
    if (!pai) {
      raizes.push(c);
      return;
    }
    if (!filhos.has(pai)) filhos.set(pai, []);
    filhos.get(pai).push(c);
  });

  const construir = (cat, nivel, caminho) => ({
    cat,
    nivel,
    caminho,
    children: [...(filhos.get(cat.slug) || [])]
      .sort(ordenar)
      .map((f) => construir(f, nivel + 1, [...caminho, cat.nome])),
  });

  return [...raizes].sort(ordenar).map((c) => construir(c, 0, []));
}

// Grupo pode ter filhos; produto é folha. Sem o campo `kind`, deduz pela folha.
function tipoDe(cat) {
  if (cat.kind) return cat.kind;
  return cat._temFilhos ? 'grupo' : 'produto';
}

function contarProdutos(cat, produtos) {
  return produtos.filter((p) => p.categoria === cat.nome).length;
}

function detalheExclusao(node, produtos) {
  const qtdProdutos = contarProdutos(node.cat, produtos);
  const avisos = [];
  if (node.children.length) avisos.push(`${node.children.length} subcategoria(s)`);
  if (qtdProdutos) avisos.push(`${qtdProdutos} produto(s)`);
  if (!avisos.length) return 'Esta ação não pode ser desfeita.';
  return `Ela tem ${avisos.join(' e ')}. O backend recusa a exclusão enquanto houver vínculos — remova ou mova esses itens antes.`;
}

/* ------------------------------ componente ------------------------------ */

export default function CategoriesSection() {
  const { data, loading, error, reload } = useAsync(() => fetchCategories(), []);
  const { data: produtosData } = useAsync(() => fetchProducts({ incluir_inativos: 1 }), []);

  const categorias = data || [];
  const produtos = produtosData || [];

  /* Filtros da lista: busca por nome e status */
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');

  /* Categorias visíveis: quem casa com o filtro MAIS os seus ancestrais, para
     a hierarquia não desaparecer da tela. */
  const categoriasVisiveis = useMemo(() => {
    const termo = search.trim().toLowerCase();
    const passaStatus = (c) =>
      statusFilter === 'todos' ||
      (statusFilter === 'ativo' ? c.is_active !== false : c.is_active === false);

    if (!termo && statusFilter === 'todos') return categorias;

    const porSlug = new Map(categorias.map((c) => [c.slug, c]));
    const manter = new Set();

    categorias.forEach((c) => {
      if (!passaStatus(c)) return;
      if (termo && !String(c.nome || '').toLowerCase().includes(termo)) return;
      manter.add(c.slug);
      let pai = c.parent;
      let guarda = 0;
      while (pai && porSlug.has(pai) && guarda < 20) {
        manter.add(pai);
        pai = porSlug.get(pai).parent;
        guarda += 1;
      }
    });

    return categorias.filter((c) => manter.has(c.slug));
  }, [categorias, search, statusFilter]);

  const arvore = useMemo(() => {
    const nos = montarArvore(categoriasVisiveis);
    const marcar = (node) => {
      node.cat._temFilhos = node.children.length > 0;
      node.children.forEach(marcar);
    };
    nos.forEach(marcar);
    return nos;
  }, [categoriasVisiveis]);

  const [fechados, setFechados] = useState(() => new Set());
  const [formAberto, setFormAberto] = useState(false);
  const [form, setForm] = useState(VAZIO);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState(null);
  const [deleting, setDeleting] = useState(null); // nó aguardando confirmação
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState(null);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const estaAberto = (slug) => !fechados.has(slug);

  function alternar(slug) {
    setFechados((atual) => {
      const next = new Set(atual);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }

  const hasFilter = statusFilter !== 'todos' || Boolean(search.trim());

  function limparFiltros() {
    setSearch('');
    setStatusFilter('todos');
  }

  // Caminho legível de cada categoria: "Eletrodomésticos › Cozinha › Geladeiras"
  const caminhoPorSlug = useMemo(() => {
    const porSlug = new Map(categorias.map((c) => [c.slug, c]));
    const map = new Map();
    categorias.forEach((c) => {
      const nomes = [c.nome];
      let atual = c;
      let guarda = 0;
      while (atual.parent && porSlug.has(atual.parent) && guarda++ < 20) {
        atual = porSlug.get(atual.parent);
        nomes.unshift(atual.nome);
      }
      map.set(c.slug, nomes.join(' › '));
    });
    return map;
  }, [categorias]);

  // Possíveis pais: só categorias de grupo, sem a própria e sem suas descendentes (evita ciclo).
  const paisDisponiveis = useMemo(() => {
    const bloqueados = new Set();
    const coletar = (slug) => {
      categorias
        .filter((c) => c.parent === slug)
        .forEach((f) => {
          bloqueados.add(f.slug);
          coletar(f.slug);
        });
    };
    if (form.slug) {
      bloqueados.add(form.slug);
      coletar(form.slug);
    }
    return categorias
      .filter((c) => !bloqueados.has(c.slug))
      .filter((c) => (c.kind || (categorias.some((x) => x.parent === c.slug) ? 'grupo' : 'produto')) === 'grupo')
      .map((c) => ({ slug: c.slug, rotulo: caminhoPorSlug.get(c.slug) || c.nome }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo));
  }, [categorias, caminhoPorSlug, form.slug]);

  const totalGrupos = categorias.filter((c) => (c.kind || 'grupo') === 'grupo').length;

  /* ------------------------------ ações ------------------------------ */

  function abrirNova(pai = '') {
    setErr(null);
    setForm({
      ...VAZIO,
      parent: pai,
      kind: pai ? 'produto' : 'grupo',
      position: categorias.filter((c) => (c.parent || '') === pai).length + 1,
    });
    setFormAberto(true);
  }

  function abrirEdicao(cat) {
    setErr(null);
    setForm({
      slug: cat.slug,
      name: cat.nome || '',
      slugInput: cat.slug || '',
      kind: cat.kind || (cat._temFilhos ? 'grupo' : 'produto'),
      parent: cat.parent || '',
      icon: cat.icon || '',
      description: cat.description || '',
      position: cat.position || 0,
      is_active: cat.is_active !== false,
    });
    setFormAberto(true);
  }

  function fecharForm() {
    setFormAberto(false);
    setForm(VAZIO);
    setErr(null);
  }

  async function submit(e) {
    e.preventDefault();
    setErr(null);

    if (!form.name.trim()) {
      setErr('Informe o nome da categoria.');
      return;
    }
    if (form.kind === 'produto' && !form.parent) {
      setErr('Categoria de produto precisa estar dentro de um grupo.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      kind: form.kind,
      parent: form.parent || null,
      icon: form.icon || '',
      description: form.description || '',
      position: Number(form.position) || 0,
      is_active: Boolean(form.is_active),
    };

    const slugInput = form.slugInput.trim();
    if (slugInput && slugInput !== form.slug) payload.slug = slugInput;

    try {
      if (form.slug) await updateCategory(form.slug, payload);
      else await createCategory(payload);
      setMsg(form.slug ? 'Categoria atualizada.' : 'Categoria criada.');
      setTimeout(() => setMsg(''), 3000);
      fecharForm();
      reload();
    } catch (e2) {
      setErr(e2);
    }
  }

  function pedirExclusao(node) {
    setErr(null);
    setDeleteErr(null);
    setDeleting(node);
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
      await deleteCategory(deleting.cat.slug);
      setDeleting(null);
      setMsg('Categoria excluída.');
      setTimeout(() => setMsg(''), 3000);
      reload();
    } catch (e2) {
      setDeleteErr(e2);
    } finally {
      setDeleteBusy(false);
    }
  }

  /* ------------------------------ render ------------------------------ */

  function renderNo(node) {
    const { cat, nivel, children } = node;
    const temFilhos = children.length > 0;
    const tipo = tipoDe(cat);
    const aberto = estaAberto(cat.slug);

    return (
      <React.Fragment key={cat.slug}>
        <tr className="border-b border-neutral-900 hover:bg-neutral-900/40">
          <td className="py-2.5 pr-3" style={{ paddingLeft: 12 + nivel * 22 }}>
            <div className="flex items-center gap-2">
              {temFilhos ? (
                <button
                  type="button"
                  onClick={() => alternar(cat.slug)}
                  aria-label={aberto ? 'Recolher' : 'Expandir'}
                  className="grid h-5 w-5 shrink-0 place-items-center rounded border border-neutral-700 text-[11px] leading-none text-neutral-400 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                >
                  {aberto ? '−' : '+'}
                </button>
              ) : (
                <span className="inline-block h-5 w-5 shrink-0" aria-hidden />
              )}

              {cat.nome}

              <span className="rounded border border-neutral-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-neutral-500">
                {tipo === 'grupo' ? 'Grupo' : 'Produto'}
              </span>
            </div>
          </td>

          <td className="py-2.5 pr-3 font-mono text-xs text-neutral-500">{cat.slug}</td>

          <td className="py-2.5 pr-3 text-neutral-400">
            {tipo === 'grupo' ? `${children.length} sub` : `${contarProdutos(cat, produtos)} prod.`}
          </td>

          <td className="py-2.5 pr-3 text-neutral-400">{cat.position}</td>

          <td className="py-3 pr-3">
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] ${
                cat.is_active === false
                  ? 'border-neutral-700 bg-neutral-900 text-neutral-400'
                  : 'border-green-800 bg-green-950/40 text-green-300'
              }`}
            >
              {cat.is_active === false ? 'Inativa' : 'Ativa'}
            </span>
          </td>

          <td className="whitespace-nowrap py-2.5 pr-4 text-right">
            {tipo === 'grupo' && (
              <button
                onClick={() => abrirNova(cat.slug)}
                className="mr-3 text-xs text-neutral-300 hover:text-[#D4AF37]"
                title="Adicionar subcategoria dentro deste grupo"
              >
                + Subcategoria
              </button>
            )}
            <button
              onClick={() => abrirEdicao(cat)}
              className="mr-3 text-xs text-[#D4AF37] hover:text-[#e6c352]"
            >
              Editar
            </button>
            <button onClick={() => pedirExclusao(node)} className="text-xs text-red-400 hover:text-red-300">
              Excluir
            </button>
          </td>
        </tr>

        {temFilhos && aberto && children.map(renderNo)}
      </React.Fragment>
    );
  }

  return (
    <section className="space-y-5">
      <SectionHeader
        title="Categorias"
        subtitle={
          hasFilter
            ? `${categoriasVisiveis.length} de ${categorias.length} nó(s)`
            : `${categorias.length} nó(s): ${totalGrupos} grupo(s) e ${
                categorias.length - totalGrupos
              } categoria(s) de produto.`
        }
        action={
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar categoria..."
              className="w-44 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <button onClick={() => abrirNova('')} className={btnGold}>
              + Nova categoria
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
                name="filter-category-status"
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

      <p className="text-xs text-neutral-500">
        <strong className="text-neutral-300">Grupo</strong> (ex.: Eletrodomésticos) pode conter outros grupos ou
        categorias de produto. <strong className="text-neutral-300">Produto</strong> (ex.: Geladeiras) é a folha —
        é nela que os produtos são cadastrados. A lista é exibida em ordem alfabética pelo nome.
      </p>

      <ErrorBox error={error} />

      {loading ? (
        <p className="text-sm text-neutral-500">Carregando categorias...</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-3 pr-3">Categoria</th>
                <th className="py-2 pr-3">Slug</th>
                <th className="py-2 pr-3">Conteúdo</th>
                <th className="py-2 pr-3">Posição</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {arvore.map(renderNo)}

              {arvore.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-neutral-500">
                    {categorias.length === 0
                      ? 'Nenhuma categoria cadastrada. Comece criando um grupo, como "Eletrodomésticos".'
                      : 'Nenhuma categoria encontrada com os filtros aplicados.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {formAberto && (
        <Modal
          title={form.slug ? 'Editar categoria' : form.parent ? 'Nova subcategoria' : 'Nova categoria'}
          onClose={fecharForm}
        >
          <form onSubmit={submit} className="space-y-4">
            <ErrorBox error={err} />

            <div>
              <label className={labelCls}>Nome *</label>
              <input
                className={inputCls}
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="Ex.: Eletrodomésticos"
              />
            </div>

            <div>
              <label className={labelCls}>Tipo *</label>
              <div className="flex gap-2">
                {['grupo', 'produto'].map((k) => {
                  const bloqueado = k === 'produto' && form.slug && categorias.some((c) => c.parent === form.slug);
                  return (
                    <button
                      key={k}
                      type="button"
                      disabled={bloqueado}
                      onClick={() => set('kind', k)}
                      className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${
                        form.kind === k
                          ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#D4AF37]'
                          : 'border-neutral-700 text-neutral-400 hover:border-[#D4AF37]/50'
                      } disabled:cursor-not-allowed disabled:opacity-40`}
                    >
                      {k === 'grupo' ? 'Grupo' : 'Produto'}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-neutral-500">
                Grupo aceita subcategorias. Produto é a folha e recebe os itens do catálogo.
                {form.slug && categorias.some((c) => c.parent === form.slug) &&
                  ' Esta categoria tem subcategorias, por isso precisa continuar como grupo.'}
              </p>
            </div>

            <div>
              <label className={labelCls}>Categoria pai {form.kind === 'produto' ? '*' : ''}</label>
              <select
                className={inputCls}
                value={form.parent}
                onChange={(e) => set('parent', e.target.value)}
                disabled={paisDisponiveis.length === 0}
              >
                <option value="">{form.kind === 'produto' ? 'Selecione o grupo' : 'Nenhuma (é um grupo raiz)'}</option>
                {paisDisponiveis.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.rotulo}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-neutral-600">
                O pai precisa ser um grupo. Categorias de produto não recebem filhas.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Slug (opcional)</label>
                <input
                  className={inputCls}
                  value={form.slugInput}
                  onChange={(e) => set('slugInput', e.target.value)}
                  placeholder="gerado automaticamente"
                />
              </div>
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

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Ícone (lucide)</label>
                <input
                  className={inputCls}
                  value={form.icon}
                  onChange={(e) => set('icon', e.target.value)}
                  placeholder="refrigerator"
                />
              </div>
              <div>
                <label className={labelCls}>Descrição</label>
                <input
                  className={inputCls}
                  value={form.description}
                  onChange={(e) => set('description', e.target.value)}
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
                {form.slug ? 'Salvar alterações' : form.parent ? 'Criar subcategoria' : 'Criar categoria'}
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
          title="Excluir categoria"
          message={
            <>
              Tem certeza que deseja excluir a categoria{' '}
              <strong className="text-white">{deleting.cat.nome}</strong>?
            </>
          }
          detail={detalheExclusao(deleting, produtos)}
          confirmLabel="Excluir categoria"
          busyLabel="Excluindo..."
          busy={deleteBusy}
          error={deleteErr}
          onCancel={cancelarExclusao}
          onConfirm={confirmarExclusao}
        />
      )}
    </section>
  );
}