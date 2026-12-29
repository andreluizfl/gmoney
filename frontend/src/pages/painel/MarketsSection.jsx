import React, { useEffect, useMemo, useState } from 'react';
import {
  fetchRegions, createRegion, updateRegion, deleteRegion,
  fetchTerritories, fetchTerritoryDefaults, fetchLanguages,
} from '../../lib/regionsApi';
import useUnitCatalog from '../../lib/useUnitCatalog';
import UnitSelect from '../../components/UnitSelect';
import { flagOf } from '../../lib/market';
import {
  inputCls, labelCls, btnGold, btnGhost, btnDanger, btnSection,
  Modal, SectionHeader, ErrorBox,
} from './ui';

const DIMENSIONS = ['length', 'mass', 'volume', 'area', 'temperature'];

const SYSTEMS = [
  { value: '', label: 'Padrão do país (CLDR)' },
  { value: 'metric', label: 'Métrico' },
  { value: 'US', label: 'EUA (imperial)' },
  { value: 'UK', label: 'Reino Unido (imperial)' },
];

const STATUS_OPTIONS = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'inativo', label: 'Inativo' },
  { value: 'todos', label: 'Ambos' },
];

const EMPTY_FORM = {
  code: '',
  name: '',
  currency: '',
  default_language: '',
  measurement_system: '',
  units: {},
  timezone: '',
  phone_prefix: '',
  tax_id_label: '',
  tax_id_required: false,
  is_active: true,
  position: 0,
};

/* Symbol of a unit code, read from the backend catalog. */
function symbolOf(groups, code) {
  if (!code) return '';
  for (const group of groups || []) {
    for (const unit of group.units || []) {
      if (unit.code === code) return unit.symbol || unit.code;
    }
  }
  return code;
}

function unitsSummary(groups, units) {
  return DIMENSIONS.map((dimension) => symbolOf(groups, units?.[dimension]))
    .filter(Boolean)
    .join(' · ');
}

/* --------------------------- country picker --------------------------- */

function CountryPicker({ onPick, onClose }) {
  const [term, setTerm] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      fetchTerritories({ q: term.trim() })
        .then((list) => {
          if (!alive) return;
          setRows(list || []);
          setError(null);
        })
        .catch((err) => {
          if (alive) setError(err?.message || 'Não foi possível listar os países.');
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [term]);

  return (
    <Modal title="Adicionar mercado" onClose={onClose} wide>
      <div className="space-y-3">
        <input
          className={inputCls}
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Buscar país (ex.: Estados, Japão, AR)..."
          autoFocus
        />

        <ErrorBox error={error} />

        {loading ? (
          <p className="text-sm text-neutral-500">Carregando países...</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-neutral-500">Nenhum país encontrado.</p>
        ) : (
          <div className="max-h-80 overflow-y-auto rounded-lg border border-neutral-800">
            {rows.map((row) => (
              <button
                key={row.code}
                type="button"
                disabled={row.registered}
                onClick={() => onPick(row.code)}
                className={`flex w-full items-center justify-between gap-3 border-b border-neutral-900 px-3 py-2 text-left text-sm transition ${
                  row.registered
                    ? 'cursor-not-allowed text-neutral-600'
                    : 'text-neutral-200 hover:bg-neutral-800'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true">{flagOf(row.code)}</span>
                  <span className="truncate">{row.name}</span>
                  <span className="font-mono text-[11px] text-neutral-500">{row.code}</span>
                </span>
                <span className="shrink-0 text-[11px] text-neutral-500">
                  {row.registered
                    ? 'já cadastrado'
                    : `${row.currency || '—'}${row.currency_symbol ? ` ${row.currency_symbol}` : ''}`}
                </span>
              </button>
            ))}
          </div>
        )}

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

function RegionForm({ form, setForm, languages, unitGroups, saving, error, onSave, onCancel, isNew }) {
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const setUnit = (dimension, code) =>
    setForm((current) => ({ ...current, units: { ...(current.units || {}), [dimension]: code } }));

  return (
    <div className="mt-4 space-y-4 rounded-lg border border-neutral-800 bg-neutral-900/60 p-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={labelCls}>Código</label>
          <input className={inputCls} value={form.code} disabled />
        </div>

        <div className="sm:col-span-2">
          <label className={labelCls}>Nome do mercado *</label>
          <input
            className={inputCls}
            value={form.name}
            onChange={(event) => set('name', event.target.value)}
          />
        </div>

        <div>
          <label className={labelCls}>Moeda (ISO 4217)</label>
          <input
            className={inputCls}
            value={form.currency}
            onChange={(event) => set('currency', event.target.value.toUpperCase())}
            placeholder="BRL"
            maxLength={3}
          />
        </div>

        <div>
          <label className={labelCls}>Idioma padrão</label>
          <select
            className={inputCls}
            value={form.default_language || ''}
            onChange={(event) => set('default_language', event.target.value)}
          >
            <option value="">Nenhum</option>
            {languages
              .filter((language) => language.is_active)
              .map((language) => (
                <option key={language.code} value={language.code}>
                  {language.native_name || language.name}
                </option>
              ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>Sistema de medida</label>
          <select
            className={inputCls}
            value={form.measurement_system || ''}
            onChange={(event) => set('measurement_system', event.target.value)}
          >
            {SYSTEMS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Usual units per dimension: the selector is the same one used on the
          product row, filtered to the dimension of the field. */}
      <div>
        <p className="mb-2 text-[11px] uppercase tracking-wide text-neutral-500">
          Unidades usuais por grandeza
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {DIMENSIONS.map((dimension) => {
            const group = (unitGroups || []).find((item) => item.dimension === dimension);
            return (
              <div key={dimension}>
                <label className={labelCls}>{group?.label || dimension}</label>
                <UnitSelect
                  groups={group ? [group] : []}
                  value={(form.units || {})[dimension] || ''}
                  onChange={(code) => setUnit(dimension, code)}
                  className={inputCls}
                  title={group?.label || dimension}
                />
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={labelCls}>Fuso horário</label>
          <input
            className={inputCls}
            value={form.timezone}
            onChange={(event) => set('timezone', event.target.value)}
            placeholder="America/Sao_Paulo"
          />
        </div>
        <div>
          <label className={labelCls}>Prefixo telefônico</label>
          <input
            className={inputCls}
            value={form.phone_prefix}
            onChange={(event) => set('phone_prefix', event.target.value)}
            placeholder="+55"
          />
        </div>
        <div>
          <label className={labelCls}>Rótulo do documento fiscal</label>
          <input
            className={inputCls}
            value={form.tax_id_label}
            onChange={(event) => set('tax_id_label', event.target.value)}
            placeholder="CPF/CNPJ"
          />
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
        <div className="flex items-end gap-4 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm text-neutral-200">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#D4AF37]"
              checked={Boolean(form.is_active)}
              onChange={(event) => set('is_active', event.target.checked)}
            />
            Ativo no site
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-200">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#D4AF37]"
              checked={Boolean(form.tax_id_required)}
              onChange={(event) => set('tax_id_required', event.target.checked)}
            />
            Exige documento fiscal
          </label>
        </div>
      </div>

      <ErrorBox error={error} />

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancelar
        </button>
        <button type="button" onClick={onSave} disabled={saving} className={btnGold}>
          {saving ? 'Salvando...' : isNew ? 'Cadastrar mercado' : 'Salvar alterações'}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------- section ------------------------------- */

export default function MarketsSection() {
  const [regions, setRegions] = useState([]);
  const [languages, setLanguages] = useState([]);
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

  const { groups: unitGroups } = useUnitCatalog();

  async function load() {
    setLoading(true);
    try {
      const [regionsData, languagesData] = await Promise.all([
        fetchRegions(),
        fetchLanguages(),
      ]);
      setRegions(Array.isArray(regionsData) ? regionsData : regionsData?.results || []);
      setLanguages(Array.isArray(languagesData) ? languagesData : languagesData?.results || []);
      setError(null);
    } catch (err) {
      setError(err?.message || 'Não foi possível carregar os mercados.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function flash(text) {
    setMessage(text);
    window.setTimeout(() => setMessage(''), 3000);
  }

  const visible = useMemo(() => {
    let list = regions;
    if (statusFilter === 'ativo') list = list.filter((row) => row.is_active !== false);
    if (statusFilter === 'inativo') list = list.filter((row) => row.is_active === false);
    const term = search.trim().toLowerCase();
    if (term) {
      list = list.filter((row) =>
        [row.name, row.code, row.currency].join(' ').toLowerCase().includes(term)
      );
    }
    return list;
  }, [regions, search, statusFilter]);

  const hasFilter = Boolean(search.trim()) || statusFilter !== 'todos';

  function clearFilters() {
    setSearch('');
    setStatusFilter('todos');
  }

  /* Country picked: the form opens with the CLDR defaults, all editable. */
  async function pickCountry(code) {
    setFormError(null);
    setPicking(false);
    try {
      const defaults = await fetchTerritoryDefaults(code);
      const languageCode = (defaults.language || '').toLowerCase();
      const known = languages.find((language) => language.code === languageCode);
      setForm({
        ...EMPTY_FORM,
        code: defaults.code,
        name: defaults.name,
        currency: defaults.currency || '',
        default_language: known ? known.code : '',
        measurement_system: defaults.measurement_system || '',
        units: defaults.units || {},
        is_active: true,
        position: regions.length,
      });
      setIsNew(true);
      if (!known && languageCode) {
        flash(
          `O idioma sugerido (${languageCode}) não está cadastrado. Cadastre-o em Configurações ou escolha outro.`
        );
      }
    } catch (err) {
      setFormError(err?.message || 'Não foi possível carregar os padrões do país.');
    }
  }

  function editRegion(row) {
    setFormError(null);
    setIsNew(false);
    setForm({
      ...EMPTY_FORM,
      ...row,
      default_language: row.default_language || '',
      units: row.units || {},
    });
  }

  async function save() {
    if (!form) return;
    if (!String(form.name || '').trim()) {
      setFormError('Informe o nome do mercado.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        code: form.code,
        name: String(form.name).trim(),
        currency: String(form.currency || '').trim().toUpperCase(),
        default_language: form.default_language || null,
        measurement_system: form.measurement_system || '',
        units: form.units || {},
        timezone: String(form.timezone || '').trim(),
        phone_prefix: String(form.phone_prefix || '').trim(),
        tax_id_label: String(form.tax_id_label || '').trim(),
        tax_id_required: Boolean(form.tax_id_required),
        is_active: Boolean(form.is_active),
        position: Number(form.position) || 0,
      };
      if (isNew) await createRegion(payload);
      else await updateRegion(form.code, payload);
      flash(isNew ? 'Mercado cadastrado.' : 'Mercado atualizado.');
      setForm(null);
      await load();
    } catch (err) {
      setFormError(err?.message || 'Não foi possível salvar o mercado.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await deleteRegion(deleting.code);
      setDeleting(null);
      flash('Mercado excluído.');
      await load();
    } catch (err) {
      setError(err?.message || 'Não foi possível excluir o mercado.');
      setDeleting(null);
    }
  }

  return (
    <section className="space-y-4">
      <SectionHeader
        title="Mercados"
        subtitle={
          hasFilter
            ? `${visible.length} de ${regions.length} mercado(s)`
            : `${regions.length} mercado(s) — em ordem alfabética`
        }
        action={
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar mercado..."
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
              + Adicionar mercado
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
                name="filter-market-status"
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
        <p className="text-sm text-neutral-500">Carregando mercados...</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-4 pr-3">Mercado</th>
                <th className="py-2 pr-3">Moeda</th>
                <th className="py-2 pr-3">Idioma</th>
                <th className="py-2 pr-3">Sistema</th>
                <th className="py-2 pr-3">Unidades usuais</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.code} className="border-b border-neutral-900 hover:bg-neutral-900/40">
                  <td className="py-3 pl-4 pr-3">
                    <div className="flex items-center gap-2">
                      <span aria-hidden="true">{flagOf(row.code)}</span>
                      <div>
                        <p className="font-medium text-neutral-100">{row.name}</p>
                        <p className="font-mono text-[11px] text-neutral-500">{row.code}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-neutral-300">
                    {row.currency}
                    {row.currency_symbol ? ` (${row.currency_symbol})` : ''}
                  </td>
                  <td className="py-3 pr-3 text-neutral-300">{row.default_language || '—'}</td>
                  <td className="py-3 pr-3 text-neutral-300">
                    {row.measurement_system || 'CLDR'}
                  </td>
                  <td className="py-3 pr-3 text-neutral-400">
                    {unitsSummary(unitGroups, row.units) || '—'}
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
                      onClick={() => editRegion(row)}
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
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-neutral-500">
                    {regions.length === 0
                      ? 'Nenhum mercado cadastrado. Use "+ Adicionar mercado".'
                      : 'Nenhum mercado encontrado com os filtros aplicados.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <RegionForm
          form={form}
          setForm={setForm}
          languages={languages}
          unitGroups={unitGroups}
          saving={saving}
          error={formError}
          isNew={isNew}
          onSave={save}
          onCancel={() => {
            setForm(null);
            setFormError(null);
          }}
        />
      )}

      {picking && <CountryPicker onPick={pickCountry} onClose={() => setPicking(false)} />}

      {deleting && (
        <Modal title="Excluir mercado" onClose={() => setDeleting(null)}>
          <div className="space-y-4">
            <p className="text-sm text-neutral-200">
              Excluir <strong className="text-white">{deleting.name}</strong>? Se houver produto,
              link ou tradução apontando para ele, a exclusão é recusada — desative em vez disso.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleting(null)} className={btnGhost}>
                Cancelar
              </button>
              <button type="button" onClick={confirmDelete} className={btnDanger}>
                Excluir mercado
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}