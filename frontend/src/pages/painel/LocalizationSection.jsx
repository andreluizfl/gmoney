import { useEffect, useState } from 'react';

import { request } from '../../lib/api';

const inputCls =
  'w-full rounded-lg border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-[#D4AF37]';
const labelCls = 'mb-1 block text-[11px] uppercase tracking-wide text-neutral-500';
const btnGold =
  'rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-black hover:brightness-110 disabled:opacity-40';
const btnGhost =
  'rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-300 hover:bg-neutral-800';
const btnDanger =
  'rounded-lg border border-red-900 px-3 py-2 text-xs text-red-300 hover:bg-red-950/60';

const VAZIO_IDIOMA = {
  code: '',
  name: '',
  native_name: '',
  gettext_locale: '',
  provider_code: '',
  fallback: '',
  is_active: true,
  position: 0,
};

const VAZIO_REGIAO = {
  code: '',
  name: '',
  currency: '',
  default_language: '',
  timezone: '',
  phone_prefix: '',
  tax_id_label: '',
  tax_id_required: false,
  is_active: true,
  position: 0,
};

function Bloco({ titulo, descricao, acoes, children }) {
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">{titulo}</h3>
          {descricao && <p className="text-[11px] text-neutral-500">{descricao}</p>}
        </div>
        <div className="flex gap-2">{acoes}</div>
      </div>
      {children}
    </div>
  );
}

function Campo({ rotulo, children }) {
  return (
    <div>
      <label className={labelCls}>{rotulo}</label>
      {children}
    </div>
  );
}

function Formulario({ campos, valores, onChange, onSalvar, onCancelar, salvando, erro, novo }) {
  return (
    <div className="mt-4 rounded-lg border border-neutral-800 bg-neutral-900/60 p-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{campos(valores, onChange)}</div>
      {erro && <p className="mt-3 text-xs text-red-400">{erro}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className={btnGhost}>
          Cancelar
        </button>
        <button type="button" onClick={onSalvar} disabled={salvando} className={btnGold}>
          {salvando ? 'Salvando...' : novo ? 'Cadastrar' : 'Salvar alterações'}
        </button>
      </div>
    </div>
  );
}

export default function LocalizationSection() {
  const [idiomas, setIdiomas] = useState([]);
  const [regioes, setRegioes] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [msg, setMsg] = useState('');

  const [formIdioma, setFormIdioma] = useState(null);
  const [formRegiao, setFormRegiao] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);

  async function carregar() {
    setCarregando(true);
    try {
      const [ls, rs] = await Promise.all([request('/languages/'), request('/regions/')]);
      setIdiomas(Array.isArray(ls) ? ls : ls?.results || []);
      setRegioes(Array.isArray(rs) ? rs : rs?.results || []);
    } catch (e) {
      setErro(e.message || 'Falha ao carregar idiomas e regiões.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  function aviso(texto) {
    setMsg(texto);
    setTimeout(() => setMsg(''), 3000);
  }

  async function salvar(recurso, valores, existe) {
    setSalvando(true);
    setErro(null);
    try {
      const payload = { ...valores };
      if (payload.fallback === '') payload.fallback = null;
      if (payload.default_language === '') payload.default_language = null;
      if (existe) {
        await request(`/${recurso}/${valores.code}/`, { method: 'PATCH', body: payload });
      } else {
        await request(`/${recurso}/`, { method: 'POST', body: payload });
      }
      aviso('Registro salvo.');
      if (recurso === 'languages') setFormIdioma(null);
      else setFormRegiao(null);
      await carregar();
    } catch (e) {
      setErro(e.message || 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(recurso, code) {
    setErro(null);
    try {
      await request(`/${recurso}/${code}/`, { method: 'DELETE' });
      aviso('Registro excluído.');
      await carregar();
    } catch (e) {
      setErro(e.message || 'Não foi possível excluir.');
    }
  }

  const setI = (chave, valor) => setFormIdioma((f) => ({ ...f, [chave]: valor }));
  const setR = (chave, valor) => setFormRegiao((f) => ({ ...f, [chave]: valor }));

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">Idiomas e regiões</h2>
          <p className="text-xs text-neutral-500">
            Todo idioma e toda região de comercialização do site nascem aqui.
          </p>
        </div>
        {msg && <span className="text-xs text-[#D4AF37]">{msg}</span>}
      </div>

      {erro && !formIdioma && !formRegiao && (
        <p className="rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-300">
          {erro}
        </p>
      )}

      <Bloco
        titulo="Idiomas"
        descricao="Idiomas ativos aparecem no seletor do site. O padrão é definido em Configurações."
        acoes={
          <button
            type="button"
            className={btnGold}
            onClick={() => {
              setErro(null);
              setFormIdioma({ ...VAZIO_IDIOMA, position: idiomas.length });
            }}
          >
            Cadastrar idioma
          </button>
        }
      >
        {carregando ? (
          <p className="text-xs text-neutral-500">Carregando...</p>
        ) : idiomas.length === 0 ? (
          <p className="text-xs text-neutral-500">Nenhum idioma cadastrado ainda.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase text-neutral-500">
              <tr>
                <th className="py-2 text-left">Código</th>
                <th className="py-2 text-left">Nome</th>
                <th className="py-2 text-left">Nativo</th>
                <th className="py-2 text-left">Fallback</th>
                <th className="py-2 text-left">Ativo</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {idiomas.map((item) => (
                <tr key={item.code} className="border-t border-neutral-800">
                  <td className="py-2 font-mono text-xs text-neutral-300">{item.code}</td>
                  <td className="py-2 text-neutral-100">{item.name}</td>
                  <td className="py-2 text-neutral-400">{item.native_name}</td>
                  <td className="py-2 text-neutral-400">{item.fallback || '—'}</td>
                  <td className="py-2 text-neutral-300">{item.is_active ? 'Sim' : 'Não'}</td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      className={`${btnGhost} mr-2`}
                      onClick={() => {
                        setErro(null);
                        setFormIdioma({ ...item, fallback: item.fallback || '' });
                      }}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className={btnDanger}
                      onClick={() => excluir('languages', item.code)}
                    >
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {formIdioma && (
          <Formulario
            novo={!idiomas.some((i) => i.code === formIdioma.code)}
            valores={formIdioma}
            onChange={setI}
            salvando={salvando}
            erro={erro}
            onCancelar={() => {
              setErro(null);
              setFormIdioma(null);
            }}
            onSalvar={() =>
              salvar('languages', formIdioma, idiomas.some((i) => i.code === formIdioma.code))
            }
            campos={(v, set) => (
              <>
                <Campo rotulo="Código (ISO 639-1)">
                  <input
                    className={inputCls}
                    value={v.code}
                    onChange={(e) => set('code', e.target.value)}
                    placeholder="pt"
                  />
                </Campo>
                <Campo rotulo="Nome">
                  <input
                    className={inputCls}
                    value={v.name}
                    onChange={(e) => set('name', e.target.value)}
                    placeholder="Português"
                  />
                </Campo>
                <Campo rotulo="Nome nativo">
                  <input
                    className={inputCls}
                    value={v.native_name}
                    onChange={(e) => set('native_name', e.target.value)}
                    placeholder="Português"
                  />
                </Campo>
                <Campo rotulo="Locale gettext">
                  <input
                    className={inputCls}
                    value={v.gettext_locale}
                    onChange={(e) => set('gettext_locale', e.target.value)}
                    placeholder="pt_BR"
                  />
                </Campo>
                <Campo rotulo="Código na API de tradução">
                  <input
                    className={inputCls}
                    value={v.provider_code}
                    onChange={(e) => set('provider_code', e.target.value)}
                    placeholder="pt"
                  />
                </Campo>
                <Campo rotulo="Fallback">
                  <select
                    className={inputCls}
                    value={v.fallback || ''}
                    onChange={(e) => set('fallback', e.target.value)}
                  >
                    <option value="">Nenhum</option>
                    {idiomas
                      .filter((i) => i.code !== v.code)
                      .map((i) => (
                        <option key={i.code} value={i.code}>
                          {i.name}
                        </option>
                      ))}
                  </select>
                </Campo>
                <Campo rotulo="Posição">
                  <input
                    type="number"
                    className={inputCls}
                    value={v.position}
                    onChange={(e) => set('position', Number(e.target.value) || 0)}
                  />
                </Campo>
                <div className="flex items-end">
                  <label className="flex items-center gap-2 text-sm text-neutral-200">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#D4AF37]"
                      checked={Boolean(v.is_active)}
                      onChange={(e) => set('is_active', e.target.checked)}
                    />
                    Ativo
                  </label>
                </div>
              </>
            )}
          />
        )}
      </Bloco>

      <Bloco
        titulo="Regiões de comercialização"
        descricao="Países onde o site vende. Moeda, idioma padrão e fuso saem daqui."
        acoes={
          <button
            type="button"
            className={btnGold}
            onClick={() => {
              setErro(null);
              setFormRegiao({ ...VAZIO_REGIAO, position: regioes.length });
            }}
          >
            Cadastrar região
          </button>
        }
      >
        {regioes.length === 0 ? (
          <p className="text-xs text-neutral-500">Nenhuma região cadastrada ainda.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase text-neutral-500">
              <tr>
                <th className="py-2 text-left">Código</th>
                <th className="py-2 text-left">Nome</th>
                <th className="py-2 text-left">Moeda</th>
                <th className="py-2 text-left">Idioma</th>
                <th className="py-2 text-left">Locale</th>
                <th className="py-2 text-left">Ativo</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {regioes.map((item) => (
                <tr key={item.code} className="border-t border-neutral-800">
                  <td className="py-2 font-mono text-xs text-neutral-300">{item.code}</td>
                  <td className="py-2 text-neutral-100">{item.name}</td>
                  <td className="py-2 text-neutral-300">{item.currency}</td>
                  <td className="py-2 text-neutral-400">{item.default_language || '—'}</td>
                  <td className="py-2 font-mono text-xs text-neutral-400">
                    {item.default_locale || '—'}
                  </td>
                  <td className="py-2 text-neutral-300">{item.is_active ? 'Sim' : 'Não'}</td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      className={`${btnGhost} mr-2`}
                      onClick={() => {
                        setErro(null);
                        setFormRegiao({
                          ...VAZIO_REGIAO,
                          ...item,
                          default_language: item.default_language || '',
                        });
                      }}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className={btnDanger}
                      onClick={() => excluir('regions', item.code)}
                    >
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {formRegiao && (
          <Formulario
            novo={!regioes.some((r) => r.code === formRegiao.code)}
            valores={formRegiao}
            onChange={setR}
            salvando={salvando}
            erro={erro}
            onCancelar={() => {
              setErro(null);
              setFormRegiao(null);
            }}
            onSalvar={() =>
              salvar('regions', formRegiao, regioes.some((r) => r.code === formRegiao.code))
            }
            campos={(v, set) => (
              <>
                <Campo rotulo="Código (ISO 3166-1 alpha-2)">
                  <input
                    className={inputCls}
                    value={v.code}
                    onChange={(e) => set('code', e.target.value)}
                    placeholder="BR"
                  />
                </Campo>
                <Campo rotulo="Nome">
                  <input
                    className={inputCls}
                    value={v.name}
                    onChange={(e) => set('name', e.target.value)}
                    placeholder="Brasil"
                  />
                </Campo>
                <Campo rotulo="Moeda (ISO 4217)">
                  <input
                    className={inputCls}
                    value={v.currency}
                    onChange={(e) => set('currency', e.target.value)}
                    placeholder="BRL"
                  />
                </Campo>
                <Campo rotulo="Idioma padrão">
                  <select
                    className={inputCls}
                    value={v.default_language || ''}
                    onChange={(e) => set('default_language', e.target.value)}
                  >
                    <option value="">Nenhum</option>
                    {idiomas
                      .filter((i) => i.is_active)
                      .map((i) => (
                        <option key={i.code} value={i.code}>
                          {i.name}
                        </option>
                      ))}
                  </select>
                </Campo>
                <Campo rotulo="Fuso horário">
                  <input
                    className={inputCls}
                    value={v.timezone}
                    onChange={(e) => set('timezone', e.target.value)}
                    placeholder="America/Sao_Paulo"
                  />
                </Campo>
                <Campo rotulo="Prefixo telefônico">
                  <input
                    className={inputCls}
                    value={v.phone_prefix}
                    onChange={(e) => set('phone_prefix', e.target.value)}
                    placeholder="+55"
                  />
                </Campo>
                <Campo rotulo="Rótulo do documento fiscal">
                  <input
                    className={inputCls}
                    value={v.tax_id_label}
                    onChange={(e) => set('tax_id_label', e.target.value)}
                    placeholder="CPF/CNPJ"
                  />
                </Campo>
                <Campo rotulo="Posição">
                  <input
                    type="number"
                    className={inputCls}
                    value={v.position}
                    onChange={(e) => set('position', Number(e.target.value) || 0)}
                  />
                </Campo>
                <div className="flex items-end gap-4">
                  <label className="flex items-center gap-2 text-sm text-neutral-200">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#D4AF37]"
                      checked={Boolean(v.is_active)}
                      onChange={(e) => set('is_active', e.target.checked)}
                    />
                    Ativo
                  </label>
                  <label className="flex items-center gap-2 text-sm text-neutral-200">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#D4AF37]"
                      checked={Boolean(v.tax_id_required)}
                      onChange={(e) => set('tax_id_required', e.target.checked)}
                    />
                    Exige documento fiscal
                  </label>
                </div>
              </>
            )}
          />
        )}
      </Bloco>
    </section>
  );
}