import React from 'react';
import {
  MousePointerClick, CalendarDays, TrendingUp, Link2, RefreshCw, ExternalLink,
  Eye, Percent, Package,
} from 'lucide-react';
import { useAsync } from '../../lib/hooks';
import { fetchLinkStats, fetchProductStats, formatDateTime } from '../../lib/store';
import { SectionHeader, ErrorBox, PendingEndpoint, btnGhost } from './ui';

const nf = new Intl.NumberFormat('pt-BR');

function diaCurto(iso) {
  const [, mes, dia] = String(iso).split('-');
  return dia ? `${dia}/${mes}` : iso;
}

function Kpi({ icon: Icon, rotulo, valor, detalhe }) {
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-neutral-500">
        <Icon className="h-3.5 w-3.5 text-[#D4AF37]" strokeWidth={1.9} />
        {rotulo}
      </div>
      <p className="mt-2 text-2xl font-black text-white">{valor}</p>
      {detalhe && <p className="mt-1 text-[11px] text-neutral-500">{detalhe}</p>}
    </div>
  );
}

/* Barras por dia: visitas (cinza) e cliques (dourado) lado a lado.
   `serie` = [{ date, views, clicks }]. */
function GraficoDias({ serie }) {
  const max = Math.max(1, ...serie.map((d) => Math.max(d.views, d.clicks)));
  return (
    <div className="flex h-40 items-end gap-1">
      {serie.map((d) => (
        <div
          key={d.date}
          className="group relative flex h-full flex-1 items-end justify-center gap-[2px]"
          title={`${diaCurto(d.date)}: ${nf.format(d.views)} visita(s), ${nf.format(d.clicks)} clique(s)`}
        >
          <div
            className="w-1/2 max-w-[9px] rounded-t bg-neutral-600/70 transition group-hover:bg-neutral-400"
            style={{ height: `${Math.max(2, (d.views / max) * 100)}%` }}
          />
          <div
            className="w-1/2 max-w-[9px] rounded-t bg-[#D4AF37]/80 transition group-hover:bg-[#D4AF37]"
            style={{ height: `${Math.max(2, (d.clicks / max) * 100)}%` }}
          />
          <span className="pointer-events-none absolute -top-7 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 text-[10px] text-neutral-200 group-hover:block">
            {diaCurto(d.date)} · {nf.format(d.views)} vis · {nf.format(d.clicks)} clq
          </span>
        </div>
      ))}
    </div>
  );
}

function BarrasLoja({ lojas, total }) {
  if (!lojas.length) return null;
  const base = Math.max(1, total);
  return (
    <div className="space-y-3">
      {lojas.map((l) => (
        <div key={l.store_slug}>
          <div className="flex items-center justify-between text-xs">
            <span className="text-neutral-300">{l.store}</span>
            <span className="font-semibold text-[#D4AF37]">{nf.format(l.clicks)}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-800">
            <div
              className="h-full rounded-full bg-[#D4AF37]"
              style={{ width: `${Math.max(2, (l.clicks / base) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function Ctr({ valor }) {
  if (!valor) return <span className="text-neutral-600">—</span>;
  return <span className="font-semibold text-[#D4AF37]">{valor.toFixed(1).replace('.', ',')}%</span>;
}

export default function DashboardSection() {
  const links = useAsync(() => fetchLinkStats(), []);
  const produtos = useAsync(() => fetchProductStats(), []);

  const loading = links.loading || produtos.loading;
  const error = links.error || produtos.error;

  const reload = () => {
    links.reload();
    produtos.reload();
  };

  const pendenteLinks =
    links.error && (links.error.status === 404 || links.error.status === 405);
  const pendenteProdutos =
    produtos.error && (produtos.error.status === 404 || produtos.error.status === 405);

  const l = links.data || {};
  const p = produtos.data || {};

  const totalCliques = l.total_clicks ?? 0;
  const totalViews = p.total_views ?? 0;
  const ctrGeral = p.ctr ?? 0;
  const serie = p.by_day || [];
  const topProdutos = p.top_products || [];
  const topLinks = l.top_links || [];
  const lojas = l.by_store || [];
  const semDados = !loading && totalCliques === 0 && totalViews === 0;

  return (
    <section className="space-y-6">
      <SectionHeader
        title="Dashboard"
        subtitle="Cliques nas ofertas e visitas às fichas de produto (cada abertura conta uma vez)."
        action={
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            className={`${btnGhost} inline-flex items-center gap-2 disabled:opacity-50`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        }
      />

      <ErrorBox error={error} />

      {loading ? (
        <p className="text-sm text-neutral-500">Carregando estatísticas...</p>
      ) : (
        <>
          {/* CLIQUES NAS OFERTAS */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              icon={MousePointerClick}
              rotulo="Total de cliques"
              valor={nf.format(totalCliques)}
              detalhe="Desde o início do rastreio"
            />
            <Kpi
              icon={CalendarDays}
              rotulo="Cliques hoje"
              valor={nf.format(l.clicks_today ?? 0)}
              detalhe={new Date().toLocaleDateString('pt-BR')}
            />
            <Kpi
              icon={TrendingUp}
              rotulo="Cliques em 7 dias"
              valor={nf.format(l.clicks_last_7_days ?? 0)}
              detalhe="Soma dos eventos da semana"
            />
            <Kpi
              icon={Link2}
              rotulo="Links rastreados"
              valor={nf.format(l.links_tracked ?? 0)}
              detalhe="Ofertas cadastradas nos produtos"
            />
          </div>

          {/* VISITAS ÀS FICHAS DE PRODUTO */}
          {pendenteProdutos ? (
            <PendingEndpoint
              path="GET /api/products/stats/"
              expected={['total_views', 'ctr', 'by_day', 'top_products']}
            />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi
                  icon={Eye}
                  rotulo="Visitas a produtos"
                  valor={nf.format(totalViews)}
                  detalhe={`${nf.format(p.products_tracked ?? 0)} produto(s) com visita`}
                />
                <Kpi
                  icon={CalendarDays}
                  rotulo="Visitas hoje"
                  valor={nf.format(p.views_today ?? 0)}
                  detalhe={new Date().toLocaleDateString('pt-BR')}
                />
                <Kpi
                  icon={TrendingUp}
                  rotulo="Visitas em 7 dias"
                  valor={nf.format(p.views_last_7_days ?? 0)}
                  detalhe="Soma dos eventos da semana"
                />
                <Kpi
                  icon={Percent}
                  rotulo="CTR geral"
                  valor={`${nf.format(ctrGeral)}%`}
                  detalhe="Cliques nas ofertas ÷ visitas às fichas"
                />
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-5">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">Visitas e cliques por dia</h3>
                  <div className="flex items-center gap-4 text-[11px] text-neutral-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-sm bg-neutral-600" />
                      visitas
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-sm bg-[#D4AF37]" />
                      cliques
                    </span>
                    <span>Últimos 30 dias</span>
                  </div>
                </div>
                {serie.length > 0 ? (
                  <GraficoDias serie={serie} />
                ) : (
                  <p className="text-xs text-neutral-500">Sem série para exibir.</p>
                )}
                <div className="mt-2 flex justify-between text-[10px] text-neutral-600">
                  <span>{serie.length ? diaCurto(serie[0].date) : ''}</span>
                  <span>{serie.length ? diaCurto(serie[serie.length - 1].date) : ''}</span>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Package className="h-4 w-4 text-[#D4AF37]" strokeWidth={1.9} />
                  <h3 className="text-sm font-semibold text-white">Produtos mais visitados</h3>
                </div>
                {topProdutos.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    Nenhuma visita registrada ainda. Cada abertura da ficha do produto conta uma vez.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-neutral-800 text-left text-[11px] uppercase tracking-wider text-neutral-500">
                          <th className="py-2 pr-3">Produto</th>
                          <th className="py-2 pr-3">Categoria</th>
                          <th className="py-2 pr-3 text-right">Visitas</th>
                          <th className="py-2 pr-3 text-right">Cliques</th>
                          <th className="py-2 pr-3 text-right">CTR</th>
                          <th className="py-2 pr-3">Última visita</th>
                          <th className="py-2 text-right">Ficha</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topProdutos.map((item) => (
                          <tr key={item.id} className="border-b border-neutral-900">
                            <td className="py-2 pr-3">
                              <p className="text-neutral-100">{item.name}</p>
                              <p className="text-[11px] text-neutral-500">{item.slug}</p>
                            </td>
                            <td className="py-2 pr-3 text-neutral-300">{item.category || '—'}</td>
                            <td className="py-2 pr-3 text-right font-semibold text-neutral-100">
                              {nf.format(item.views)}
                            </td>
                            <td className="py-2 pr-3 text-right text-neutral-300">
                              {nf.format(item.clicks)}
                            </td>
                            <td className="py-2 pr-3 text-right">
                              <Ctr valor={item.ctr} />
                            </td>
                            <td className="py-2 pr-3 text-[11px] text-neutral-500">
                              {item.last_viewed_at ? formatDateTime(item.last_viewed_at) : '—'}
                            </td>
                            <td className="py-2 text-right">
                              <a
                                href={`/produto/${item.id}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-[#D4AF37]"
                              >
                                abrir
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {semDados && (
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-6 text-sm text-neutral-400">
              Ainda não há eventos registrados. Cada abertura de oferta passa por{' '}
              <code className="text-[#D4AF37]">/api/links/&lt;id&gt;/go/</code> e cada abertura de
              ficha de produto chama{' '}
              <code className="text-[#D4AF37]">/api/products/&lt;id&gt;/view/</code> — os dois
              aparecem aqui.
            </div>
          )}

          {/* LINKS */}
          <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
            <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-5">
              <h3 className="mb-4 text-sm font-semibold text-white">Links mais clicados</h3>
              {pendenteLinks ? (
                <PendingEndpoint
                  path="GET /api/links/stats/"
                  expected={['total_clicks', 'by_day', 'top_links', 'by_store']}
                />
              ) : topLinks.length === 0 ? (
                <p className="text-xs text-neutral-500">Nenhum link cadastrado.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-neutral-800 text-left text-[11px] uppercase tracking-wider text-neutral-500">
                        <th className="py-2 pr-3">Produto</th>
                        <th className="py-2 pr-3">Loja</th>
                        <th className="py-2 pr-3 text-right">Cliques</th>
                        <th className="py-2 pr-3">Último</th>
                        <th className="py-2 text-right">Abrir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topLinks.map((item) => (
                        <tr key={item.id} className="border-b border-neutral-900">
                          <td className="py-2 pr-3">
                            <p className="text-neutral-100">{item.product}</p>
                            <p className="text-[11px] text-neutral-500">{item.product_slug}</p>
                          </td>
                          <td className="py-2 pr-3 text-neutral-300">{item.store}</td>
                          <td className="py-2 pr-3 text-right font-semibold text-[#D4AF37]">
                            {nf.format(item.clicks)}
                          </td>
                          <td className="py-2 pr-3 text-[11px] text-neutral-500">
                            {item.last_clicked_at ? formatDateTime(item.last_clicked_at) : '—'}
                          </td>
                          <td className="py-2 text-right">
                            <a
                              href={item.click_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-[#D4AF37]"
                            >
                              ir
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-5">
              <h3 className="mb-4 text-sm font-semibold text-white">Cliques por loja</h3>
              <BarrasLoja lojas={lojas} total={totalCliques} />
              {lojas.length === 0 && <p className="text-xs text-neutral-500">Sem dados.</p>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}