import React, { useEffect, useState } from 'react';
import { fetchLanguages, fetchSiteLanguage, saveSiteLanguage } from '../../lib/regionsApi';
import { inputCls, labelCls, btnGold } from './ui';

/*
 * Site default language — the block inside Settings.
 *
 * Reads and writes SiteSettings.default_language through the localization
 * endpoint; the language list is the one registered in the panel.
 */
export default function SiteLanguageCard() {
  const [languages, setLanguages] = useState([]);
  const [current, setCurrent] = useState('');
  const [value, setValue] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    Promise.all([fetchLanguages(), fetchSiteLanguage()])
      .then(([list, site]) => {
        if (!alive) return;
        const rows = Array.isArray(list) ? list : list?.results || [];
        setLanguages(rows);
        setCurrent(site?.default_language || '');
        setValue(site?.default_language || '');
      })
      .catch((err) => {
        if (alive) setError(err?.message || 'Não foi possível carregar o idioma do site.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveSiteLanguage(value);
      setCurrent(saved?.default_language || value);
      setMessage('Idioma padrão do site atualizado.');
      window.setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      setError(err?.message || 'Não foi possível salvar o idioma padrão.');
    } finally {
      setSaving(false);
    }
  }

  const active = languages.filter((language) => language.is_active);

  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-white">Idioma do site</h3>
        <p className="text-[11px] text-neutral-500">
          Idioma usado quando o visitante não escolhe outro. Os idiomas disponíveis são os
          cadastrados no painel.
        </p>
      </div>

      {loading ? (
        <p className="text-xs text-neutral-500">Carregando...</p>
      ) : active.length === 0 ? (
        <p className="text-xs text-neutral-500">
          Nenhum idioma ativo cadastrado. Cadastre um idioma antes de definir o padrão.
        </p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56">
            <label className={labelCls}>Idioma padrão</label>
            <select
              className={inputCls}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            >
              <option value="">Nenhum</option>
              {active.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.native_name || language.name} ({language.code})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={save}
            disabled={saving || value === current}
            className={btnGold}
          >
            {saving ? 'Salvando...' : 'Salvar idioma'}
          </button>
        </div>
      )}

      {message && <p className="mt-3 text-xs text-green-400">{message}</p>}
      {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
    </div>
  );
}