import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Server, User as UserIcon, Clock, Activity } from 'lucide-react';
import { request } from '../../lib/api';
import { fetchMe } from '../../lib/store';
import { API_ENDPOINTS } from '../../lib/endpoints';
import { SectionHeader } from './ui';

// Recursos sondados em tempo real
const PROBES = [
  { path: '/segments/', recurso: 'Segmentos' },
  { path: '/categories/', recurso: 'Categorias' },
  { path: '/products/', recurso: 'Produtos' },
  { path: '/stores/', recurso: 'Lojas afiliadas' },
  { path: '/attributes/', recurso: 'Atributos' },
  { path: '/gifts/', recurso: 'Presentes' },
  { path: '/articles/', recurso: 'Artigos' },
];

const BADGE = {
  online: 'bg-green-950/60 text-green-400',
  pendente: 'bg-yellow-950/60 text-yellow-400',
  erro: 'bg-red-950/60 text-red-400',
};

const LABEL = { online: 'Online', pendente: 'Pendente', erro: 'Erro' };

function Card({ icon: Icon, titulo, valor, detalhe, tom = 'neutral' }) {
  const cor =
    tom === 'ok' ? 'text-green-400' : tom === 'erro' ? 'text-red-400' : 'text-neutral-100';
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-4">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-neutral-500">
        <Icon className="h-3.5 w-3.5" />
        {titulo}
      </div>
      <p className={`mt-2 truncate text-lg font-bold ${cor}`} title={valor}>
        {valor}
      </p>
      {detalhe && <p className="mt-1 truncate text-[11px] text-neutral-500">{detalhe}</p>}
    </div>
  );
}

export default function SystemSection() {
  const [items, setItems] = useState(null);
  const [total, setTotal] = useState(null);
  const [checking, setChecking] = useState(false);
  const [lastRun, setLastRun] = useState(null);
  const [me, setMe] = useState(null);

  const rodar = useCallback(async () => {
    setChecking(true);
    const t0 = performance.now();

    const resultado = await Promise.all(
      PROBES.map(async (p) => {
        const start = performance.now();
        try {
          const data = await request(p.path);
          return {
            ...p,
            estado: 'online',
            http: 200,
            ms: Math.round(performance.now() - start),
            total: Array.isArray(data) ? data.length : null,
          };
        } catch (err) {
          const status = err.status || 0;
          return {
            ...p,
            estado: status === 404 || status === 405 ? 'pendente' : 'erro',
            http: status,
            ms: Math.round(performance.now() - start),
            mensagem: err.message,
          };
        }
      })
    );

    setItems(resultado);
    setTotal(Math.round(performance.now() - t0));
    setLastRun(new Date());
    fetchMe()
      .then(setMe)
      .catch(() => setMe(null));
    setChecking(false);
  }, []);

  useEffect(() => {
    rodar();
  }, [rodar]);

  const lista = items || [];
  const online = lista.filter((i) => i.estado === 'online').length;
  const pendentes = lista.filter((i) => i.estado === 'pendente').length;
  const erros = lista.filter((i) => i.estado === 'erro').length;

  const apiBase = import.meta.env.VITE_API_URL || '/api';
  const contratoPendente = API_ENDPOINTS.filter((e) => e.status === 'pendente').length;

  const tomApi = checking ? 'neutral' : erros === 0 && online > 0 ? 'ok' : 'erro';

  return (
    <section className="space-y-6">
      <SectionHeader
        title="Status do Sistema"
        subtitle="Saúde da conexão com a API do Django e cobertura de endpoints."
        action={
          <button
            onClick={rodar}
            disabled={checking}
            className="inline-flex items-center gap-2 rounded-lg border border-neutral-700 px-4 py-2 text-sm text-neutral-300 transition hover:border-[#D4AF37] hover:text-[#D4AF37] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Verificando...' : 'Verificar novamente'}
          </button>
        }
      />

      {/* CARDS */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card
          icon={Server}
          titulo="Conexão com a API"
          valor={checking ? 'Verificando...' : erros === 0 && online > 0 ? 'Online' : 'Com falhas'}
          detalhe={apiBase}
          tom={tomApi}
        />
        <Card
          icon={Activity}
          titulo="Recursos respondendo"
          valor={checking ? '—' : `${online} de ${lista.length}`}
          detalhe={`${pendentes} pendente(s) · ${erros} com erro`}
        />
        <Card
          icon={UserIcon}
          titulo="Usuário autenticado"
          valor={me?.username || me?.email || '—'}
          detalhe={me ? 'Token válido' : 'Não foi possível confirmar'}
        />
        <Card
          icon={Clock}
          titulo="Última verificação"
          valor={lastRun ? lastRun.toLocaleTimeString('pt-BR') : '—'}
          detalhe={total !== null ? `${total} ms no total` : null}
        />
      </div>

      {/* SONDAGEM POR RECURSO */}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-neutral-200">Sondagem dos recursos</h3>
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-4 pr-3">Recurso</th>
                <th className="py-2 pr-3">Endpoint</th>
                <th className="py-2 pr-3">HTTP</th>
                <th className="py-2 pr-3">Tempo</th>
                <th className="py-2 pr-4">Resultado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((i) => (
                <tr key={i.path} className="border-b border-neutral-900">
                  <td className="py-2.5 pl-4 pr-3 text-neutral-100">{i.recurso}</td>
                  <td className="py-2.5 pr-3 font-mono text-xs text-neutral-400">/api{i.path}</td>
                  <td className="py-2.5 pr-3 font-mono text-xs text-neutral-500">
                    {i.http || '—'}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-neutral-500">{i.ms} ms</td>
                  <td className="py-2.5 pr-4">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${BADGE[i.estado]}`}
                      title={i.mensagem || undefined}
                    >
                      {LABEL[i.estado]}
                      {i.estado === 'online' && i.total !== null ? ` · ${i.total} item(ns)` : ''}
                    </span>
                  </td>
                </tr>
              ))}
              {checking && !lista.length && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-neutral-500">
                    Sondando os endpoints...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-neutral-600">
          "Pendente" significa que o endpoint ainda não existe no backend (404) — é o caso de
          Presentes e Artigos. "Erro" indica falha de rede, 401 ou 500.
        </p>
      </div>

      {/* CONTRATO DE ENDPOINTS */}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-neutral-200">
          Contrato de endpoints ({contratoPendente} pendente(s) no backend)
        </h3>
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-4 pr-3">Método</th>
                <th className="py-2 pr-3">Endpoint</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-4">Nota</th>
              </tr>
            </thead>
            <tbody>
              {API_ENDPOINTS.map((e) => (
                <tr key={e.method + e.path} className="border-b border-neutral-900">
                  <td className="py-2 pl-4 pr-3 text-xs text-neutral-400">{e.method}</td>
                  <td className="py-2 pr-3 font-mono text-xs text-neutral-200">{e.path}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        e.status === 'ok'
                          ? 'bg-green-950/60 text-green-400'
                          : 'bg-yellow-950/60 text-yellow-400'
                      }`}
                    >
                      {e.status === 'ok' ? 'Existe' : 'Pendente'}
                    </span>
                  </td>
                  <td className="py-2 pr-4 text-xs text-neutral-500">{e.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}