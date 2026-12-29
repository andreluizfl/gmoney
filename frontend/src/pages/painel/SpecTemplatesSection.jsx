import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAsync } from '../../lib/hooks';
import {
  fetchSpecTemplates, createSpecTemplate, updateSpecTemplate, deleteSpecTemplate,
  fetchCategories, fetchAttributes,
} from '../../lib/store';
import useUnitCatalog from '../../lib/useUnitCatalog';
import UnitSelect, { resolveUnitCode } from '../../components/UnitSelect';
import {
  inputCls, labelCls, btnGold, btnGhost, btnDanger, btnSection,
  Modal, SectionHeader, FormSection, ErrorBox, PendingEndpoint,
} from './ui';
import { ConfirmDialog } from './dialogs';
import {
  moveItem, useRowOrder, useGridNavigation, DragHandle, OrderArrows,
} from './sortable';

const STATUS_OPTIONS = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'inativo', label: 'Inativo' },
  { value: 'todos', label: 'Ambos' },
];

/* ------------------------------ form ------------------------------ */

function TemplateForm({ template, categories, onCancel, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: template?.name || '',
    category: template?.category || '',
    description: template?.description || '',
    is_active: template?.is_active !== false,
    items: (template?.items || []).map((item) => ({
      attribute: item.attribute || '',
      chave: item.nome || item.key || '',
      default_value: item.default_value || '',
      unidade: item.unit || '',
    })),
  }));

  const [attributes, setAttributes] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const { groups: unitGroups } = useUnitCatalog();

  const itemsListRef = useRef(null);
  const grid = useGridNavigation(itemsListRef);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    if (!form.category) {
      setAttributes([]);
      return undefined;
    }
    let alive = true;
    fetchAttributes({ categoria: form.category })
      .then((list) => alive && setAttributes(list || []))
      .catch(() => alive && setAttributes([]));
    return () => {
      alive = false;
    };
  }, [form.category]);

  const addItem = () =>
    setForm((current) => ({
      ...current,
      items: [...current.items, { attribute: '', chave: '', default_value: '', unidade: '' }],
    }));

  const removeItem = (index) =>
    setForm((current) => ({
      ...current,
      items: current.items.filter((_, idx) => idx !== index),
    }));

  const setItem = (index, key, value) =>
    setForm((current) => ({
      ...current,
      items: current.items.map((item, idx) => (idx === index ? { ...item, [key]: value } : item)),
    }));

  const setItemKey = (index, value) =>
    setForm((current) => ({
      ...current,
      items: current.items.map((item, idx) => {
        if (idx !== index) return item;
        const cleaned = value.trim().toLowerCase();
        const match = cleaned ? attributes.find((a) => a.name.toLowerCase() === cleaned) : null;
        return {
          ...item,
          chave: value,
          attribute: match ? match.id : '',
          unidade: resolveUnitCode(match?.unit, unitGroups) || item.unidade || '',
        };
      }),
    }));

  const moveItemRow = (from, to) =>
    setForm((current) => ({ ...current, items: moveItem(current.items, from, to) }));

  const order = useRowOrder({ total: form.items.length, onMove: moveItemRow });

  async function submit(event) {
    event.preventDefault();
    setError(null);

    if (!form.name.trim()) {
      setError('Informe o nome do combo.');
      return;
    }
    if (!form.category) {
      setError('Escolha a categoria de produto.');
      return;
    }

    const items = form.items
      .filter((item) => String(item.chave || '').trim())
      .map((item, index) => ({
        attribute: item.attribute || null,
        key: String(item.chave).trim(),
        unit: item.unidade || '',
        default_value: String(item.default_value || '').trim(),
        position: index,
      }));

    if (!items.length) {
      setError('Adicione ao menos uma característica ao combo.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category,
        description: form.description.trim(),
        is_active: Boolean(form.is_active),
        items,
      };
      if (template?.id) await updateSpecTemplate(template.id, payload);
      else await createSpecTemplate(payload);
      onSaved(template?.id ? 'Combo atualizado.' : 'Combo criado.');
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  const itemCount = form.items.length;

  return (
    <form onSubmit={submit} className="space-y-5">
      <ErrorBox error={error} />

      {/* 1. COMBO DATA */}
      <FormSection title="Dados do combo" hint="Nome, categoria de produto e descrição curta.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Nome do combo *</label>
            <input
              className={inputCls}
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              placeholder="Ex.: Geladeira padrão"
            />
          </div>

          <div>
            <label className={labelCls}>Categoria de produto *</label>
            <select
              className={inputCls}
              value={form.category}
              onChange={(event) => set('category', event.target.value)}
            >
              <option value="">Selecione</option>
              {categories.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {category.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className={labelCls}>Descrição (opcional)</label>
            <input
              className={inputCls}
              value={form.description}
              onChange={(event) => set('description', event.target.value)}
              placeholder="Para que serve este combo"
            />
          </div>
        </div>
      </FormSection>

      {/* 2. COMBO CHARACTERISTICS */}
      <FormSection
        title="Características do combo"
        count={`${itemCount} característica(s)`}
        hint="A ordem das características é a ordem em que o combo é aplicado no produto. O valor sugerido é SOMENTE número; a unidade vem do combobox ao lado e é levada junto ao aplicar o combo. Setas ↑/↓ mudam de linha."
        action={
          <button type="button" onClick={addItem} className={btnSection}>
            + Adicionar característica
          </button>
        }
      >
        {!form.category && (
          <p className="mb-2 text-[11px] text-neutral-600">
            Escolha a categoria para ver as chaves sugeridas do catálogo.
          </p>
        )}

        <div ref={itemsListRef} onKeyDown={grid.onKeyDown} className="space-y-1">
          {form.items.map((item, index) => {
            const attribute = attributes.find((a) => a.id === item.attribute);
            const unitCode = item.unidade || resolveUnitCode(attribute?.unit, unitGroups);
            return (
              <div key={index} {...order.rowProps(index)} className={order.rowClass(index)}>
                <div className="flex items-start gap-1.5">
                  <DragHandle order={order} index={index} />

                  <input
                    className={inputCls}
                    list={`tpl-keys-${index}`}
                    value={item.chave}
                    onChange={(event) => setItemKey(index, event.target.value)}
                    placeholder="Chave (ex.: Volume)"
                    data-cell={`${index}:0`}
                    data-total={itemCount}
                    data-columns={2}
                  />
                  <datalist id={`tpl-keys-${index}`}>
                    {attributes.map((a) => (
                      <option key={a.id} value={a.name} />
                    ))}
                  </datalist>

                  <input
                    className={inputCls}
                    value={item.default_value}
                    onChange={(event) => setItem(index, 'default_value', event.target.value)}
                    placeholder="Valor sugerido (opcional)"
                    inputMode="decimal"
                    data-cell={`${index}:1`}
                    data-total={itemCount}
                    data-columns={2}
                  />

                  <UnitSelect
                    groups={unitGroups}
                    value={unitCode}
                    onChange={(next) => setItem(index, 'unidade', next)}
                    className={`${inputCls} !w-44 shrink-0`}
                  />

                  <OrderArrows order={order} index={index} total={itemCount} />

                  <button type="button" onClick={() => removeItem(index)} className={btnDanger}>
                    ✕
                  </button>
                </div>
              </div>
            );
          })}

          {form.items.length === 0 && (
            <p className="text-xs text-neutral-500">
              Nenhuma característica. Use "+ Adicionar característica".
            </p>
          )}
        </div>

        <p className="mt-2 text-[11px] text-neutral-600">
          Para reordenar, arraste pelo punho (⋮⋮) ou use as setas ↑/↓ da linha selecionada.
        </p>
      </FormSection>

      {/* 3. PUBLISHING */}
      <FormSection title="Disponibilidade" hint="Controla se o combo aparece no painel de produtos.">
        <label className="flex items-center gap-2 text-sm text-neutral-300">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(event) => set('is_active', event.target.checked)}
            className="h-4 w-4 accent-[#D4AF37]"
          />
          Combo disponível no painel
        </label>
      </FormSection>

      <div className="flex gap-3 pt-1">
        <button type="submit" disabled={saving} className={btnGold}>
          {saving ? 'Salvando...' : template?.id ? 'Salvar alterações' : 'Criar combo'}
        </button>
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/* -------------------------------- listing -------------------------------- */

export default function SpecTemplatesSection() {
  const { data, loading, error, reload } = useAsync(() => fetchSpecTemplates(), []);
  const { data: catsData } = useAsync(() => fetchCategories(), []);
  const [openTemplate, setOpenTemplate] = useState(undefined);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [message, setMessage] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');

  const templates = useMemo(
    () =>
      [...(data || [])].sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR')
      ),
    [data]
  );

  const categories = useMemo(() => {
    const rows = catsData || [];
    const groups = new Set(rows.map((c) => c.parent).filter(Boolean));
    return rows
      .filter((c) => (c.kind ? c.kind === 'produto' : Boolean(c.parent) && !groups.has(c.slug)))
      .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  }, [catsData]);

  const categoryOptions = useMemo(() => {
    const mapa = new Map();
    templates.forEach((t) => {
      if (t.category && !mapa.has(t.category)) {
        mapa.set(t.category, t.category_name || t.category);
      }
    });
    return [...mapa.entries()]
      .map(([slug, nome]) => ({ slug, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [templates]);

  const visible = useMemo(() => {
    let list = templates;
    if (categoryFilter) list = list.filter((t) => t.category === categoryFilter);
    if (statusFilter === 'ativo') list = list.filter((t) => t.is_active !== false);
    if (statusFilter === 'inativo') list = list.filter((t) => t.is_active === false);
    const term = search.trim().toLowerCase();
    if (term) list = list.filter((t) => String(t.name || '').toLowerCase().includes(term));
    return list;
  }, [templates, categoryFilter, statusFilter, search]);

  const hasFilter =
    Boolean(categoryFilter) || statusFilter !== 'todos' || Boolean(search.trim());

  function clearFilters() {
    setSearch('');
    setCategoryFilter('');
    setStatusFilter('todos');
  }

  const pending = error && (error.status === 404 || error.status === 405);
  if (pending) {
    return (
      <section className="space-y-4">
        <SectionHeader title="Especificações" subtitle="Combos de especificações por categoria." />
        <PendingEndpoint
          path="/api/spec-templates/"
          expected={['name', 'category', 'items[]', 'is_active']}
        />
      </section>
    );
  }

  function flash(text) {
    setMessage(text);
    setTimeout(() => setMessage(''), 3000);
  }

  function requestDelete(template) {
    setDeleteError(null);
    setDeleting(template);
  }

  function cancelDelete() {
    if (deleteBusy) return;
    setDeleting(null);
    setDeleteError(null);
  }

  async function confirmDelete() {
    if (!deleting || deleteBusy) return;
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      await deleteSpecTemplate(deleting.id);
      setDeleting(null);
      flash('Combo excluído.');
      reload();
    } catch (err) {
      setDeleteError(err);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <section className="space-y-6">
      <SectionHeader
        title="Especificações"
        subtitle={
          hasFilter
            ? `${visible.length} de ${templates.length} combo(s)`
            : `${templates.length} combo(s) — em ordem alfabética`
        }
        action={
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar combo..."
              className="w-44 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <button onClick={() => setOpenTemplate(null)} className={btnGold}>
              + Novo combo
            </button>
          </div>
        }
      />

      {/* FILTROS */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <label htmlFor="filter-spec-category" className="shrink-0 text-xs text-neutral-400">
              Categoria
            </label>
            <select
              id="filter-spec-category"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              className="w-56 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="">Todas as categorias</option>
              {categoryOptions.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.nome}
                </option>
              ))}
            </select>
          </div>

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
                  name="filter-spec-status"
                  value={option.value}
                  checked={statusFilter === option.value}
                  onChange={() => setStatusFilter(option.value)}
                  className="h-3.5 w-3.5 accent-[#D4AF37]"
                />
                {option.label}
              </label>
            ))}
          </fieldset>
        </div>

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
        <p className="text-sm text-neutral-500">Carregando combos...</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-4 pr-3">Combo</th>
                <th className="py-2 pr-3">Categoria</th>
                <th className="py-2 pr-3">Características</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((template) => (
                <tr key={template.id} className="border-b border-neutral-900 hover:bg-neutral-900/40">
                  <td className="py-3 pl-4 pr-3">
                    <p className="font-medium text-neutral-100">{template.name}</p>
                    {template.description && (
                      <p className="text-xs text-neutral-500">{template.description}</p>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-neutral-300">
                    {template.category_name || template.category}
                  </td>
                  <td className="py-3 pr-3 text-neutral-400">
                    <div className="flex flex-wrap gap-1">
                      {(template.items || []).map((item) => (
                        <span
                          key={item.id}
                          className="rounded border border-neutral-800 px-1.5 py-0.5 text-[11px] text-neutral-400"
                        >
                          {item.nome || item.key}
                          {item.unidade ? ` (${item.unidade})` : ''}
                        </span>
                      ))}
                      {(template.items || []).length === 0 && '—'}
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] ${
                        template.is_active === false
                          ? 'border-neutral-700 bg-neutral-900 text-neutral-400'
                          : 'border-green-800 bg-green-950/40 text-green-300'
                      }`}
                    >
                      {template.is_active === false ? 'Inativo' : 'Ativo'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-right">
                    <button
                      onClick={() => setOpenTemplate(template)}
                      className="mr-3 text-xs text-[#D4AF37] hover:text-[#e6c352]"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => requestDelete(template)}
                      className="text-xs text-red-400 hover:text-red-300"
                    >
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-neutral-500">
                    {templates.length === 0
                      ? 'Nenhum combo cadastrado. Crie um, como "Geladeira padrão".'
                      : 'Nenhum combo encontrado com os filtros aplicados.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {openTemplate !== undefined && (
        <Modal
          title={openTemplate ? 'Editar combo' : 'Novo combo de especificações'}
          onClose={() => setOpenTemplate(undefined)}
          wide
        >
          <TemplateForm
            template={openTemplate}
            categories={categories}
            onCancel={() => setOpenTemplate(undefined)}
            onSaved={(text) => {
              setOpenTemplate(undefined);
              flash(text);
              reload();
            }}
          />
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="Excluir combo"
          message={
            <>
              Tem certeza que deseja excluir o combo{' '}
              <strong className="text-white">{deleting.name}</strong>?
            </>
          }
          detail="Os produtos que já usaram o combo não são afetados — as características deles ficam salvas no próprio produto."
          confirmLabel="Excluir combo"
          busyLabel="Excluindo..."
          busy={deleteBusy}
          error={deleteError}
          onCancel={cancelDelete}
          onConfirm={confirmDelete}
        />
      )}
    </section>
  );
}