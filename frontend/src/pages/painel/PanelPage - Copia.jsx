import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  LayoutDashboard, Package, Gift, FolderTree, Store, FileText, Activity,
  Settings, ShieldCheck, ExternalLink, LogOut, ListChecks, Globe, Languages,
} from 'lucide-react';
import Head from '../../components/Head';
import { UNAUTHORIZED_EVENT } from '../../lib/api';
import { isAuthenticated, login, logout, fetchMe } from '../../lib/store';
import { inputCls, labelCls, btnGold } from './ui';
import DashboardSection from './DashboardSection';
import ProductsSection from './ProductsSection';
import GiftsSection from './GiftsSection';
import CategoriesSection from './CategoriesSection';
import StoresSection from './StoresSection';
import ArticlesSection from './ArticlesSection';
import SpecTemplatesSection from './SpecTemplatesSection';
import MarketsSection from './MarketsSection';
import LanguagesSection from './LanguagesSection';
import SystemSection from './SystemSection';
import SettingsSection from './SettingsSection';

/* Subpáginas do painel React */
const SECTIONS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'produtos', label: 'Produtos', icon: Package },
  { id: 'especificacoes', label: 'Especificações', icon: ListChecks },
  { id: 'presentes', label: 'Presentes', icon: Gift },
  { id: 'categorias', label: 'Categorias', icon: FolderTree },
  { id: 'lojas', label: 'Lojas de afiliado', icon: Store },
  { id: 'artigos', label: 'Artigos', icon: FileText },
  { id: 'mercados', label: 'Mercados', icon: Globe },
  { id: 'idiomas', label: 'Idiomas', icon: Languages },
  { id: 'configuracoes', label: 'Configurações', icon: Settings },
  { id: 'status', label: 'Status do Sistema', icon: Activity },
];

/* Link externo — admin nativo do Django (fora do React) */
const DJANGO_ADMIN_URL =
  import.meta.env.VITE_DJANGO_ADMIN_URL || 'http://localhost:8000/admin/';

/* URL antiga (?secao=sistema) continua funcionando */
const LEGACY = { sistema: 'status' };

function LoginForm({ onLoggedIn }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username.trim(), password);
      onLoggedIn?.();
    } catch (err) {
      setError(
        err.status === 400 || err.status === 401
          ? 'Usuário ou senha inválidos.'
          : err.message
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-4">
      <div className="w-full max-w-sm rounded-xl border border-neutral-800 bg-neutral-900 p-8">
        <div className="mb-8 text-center">
          <div className="mb-1 text-2xl font-bold tracking-wide text-[#D4AF37]">GMONEY</div>
          <div className="text-sm text-neutral-400">Painel Administrativo</div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={labelCls}>Usuário</label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              className={inputCls}
              placeholder="editor"
            />
          </div>
          <div>
            <label className={labelCls}>Senha</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className={inputCls}
              placeholder="••••••••"
            />
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <button type="submit" disabled={loading} className={`${btnGold} w-full`}>
            {loading ? 'Entrando...' : 'Entrar'}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] text-neutral-600">
          Acesso criado no backend com <code>manage.py createsuperuser</code> ou usuário do grupo de editores.
        </p>
      </div>
    </div>
  );
}

export default function PanelPage() {
  const [authed, setAuthed] = useState(isAuthenticated());
  const [user, setUser] = useState(null);
  const [params, setParams] = useSearchParams();
  const raw = params.get('secao') || 'dashboard';
  const secao = LEGACY[raw] || raw;
  const section = SECTIONS.some((s) => s.id === secao) ? secao : 'dashboard';

  // Qualquer 401 da API desloga o painel
  useEffect(() => {
    const onUnauthorized = () => {
      setAuthed(false);
      setUser(null);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  // Confirma o token salvo e pega o nome de usuário
  useEffect(() => {
    if (!authed) return;
    fetchMe()
      .then(setUser)
      .catch(() => {});
  }, [authed]);

  if (!authed) return <LoginForm onLoggedIn={() => setAuthed(true)} />;

  const go = (id) => setParams(id === 'dashboard' ? {} : { secao: id });

  async function handleLogout() {
    await logout();
    setAuthed(false);
    setUser(null);
  }

  const iniciais = (user?.username || 'G').slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      <Head title="Painel - Gmoney Consultoria" />

      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-neutral-800 bg-neutral-900 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#D4AF37] text-sm font-bold text-black">
            G
          </span>
          <div className="leading-tight">
            <p className="text-sm font-bold text-[#D4AF37]">Gmoney Consultoria</p>
            <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Painel Admin</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {user?.username && (
            <span className="hidden rounded-lg border border-neutral-800 bg-neutral-950 px-2 py-1 text-xs text-neutral-400 sm:inline">
              {user.username}
            </span>
          )}
          <Link to="/" className="text-sm text-neutral-400 transition-colors hover:text-white">
            Ver site →
          </Link>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs text-neutral-300 transition-colors hover:bg-neutral-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row">
        {/* BARRA LATERAL */}
        <aside className="lg:w-60 lg:shrink-0">
          <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-3">
            {/* Usuário */}
            <div className="mb-3 hidden items-center gap-3 border-b border-neutral-800 px-2 pb-3 lg:flex">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-neutral-700 bg-neutral-800 text-xs font-semibold text-[#D4AF37]">
                {iniciais}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-neutral-100">
                  {user?.username || 'Editor'}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-neutral-500">
                  Sessão autenticada
                </p>
              </div>
            </div>

            {/* Subpáginas */}
            <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              {SECTIONS.map((s) => {
                const Icon = s.icon;
                const ativo = section === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => go(s.id)}
                    className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition ${
                      ativo
                        ? 'bg-[#D4AF37] font-semibold text-black'
                        : 'text-neutral-400 hover:bg-neutral-800 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={ativo ? 2.2 : 1.75} />
                    {s.label}
                  </button>
                );
              })}
            </nav>

            {/* DESTINO EXTERNO — admin do Django */}
            <div className="mt-3 border-t border-neutral-800 pt-3">
              <a
                href={DJANGO_ADMIN_URL}
                target="_blank"
                rel="noreferrer"
                title={`Abre ${DJANGO_ADMIN_URL} em nova aba`}
                className="flex items-start gap-2 rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 px-3 py-2.5 text-sm text-[#D4AF37] transition hover:border-[#D4AF37] hover:bg-[#D4AF37]/10"
              >
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.9} />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="flex items-center gap-1 font-medium">
                    Admin do Sistema
                    <ExternalLink className="h-3 w-3" />
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-[#D4AF37]/70">
                    Django admin · nova aba
                  </span>
                </span>
              </a>
            </div>
          </div>
        </aside>

        {/* CONTEÚDO */}
        <main className="min-w-0 flex-1">
          {section === 'dashboard' && <DashboardSection />}
          {section === 'produtos' && <ProductsSection />}
          {section === 'especificacoes' && <SpecTemplatesSection />}
          {section === 'presentes' && <GiftsSection />}
          {section === 'categorias' && <CategoriesSection />}
          {section === 'lojas' && <StoresSection />}
          {section === 'artigos' && <ArticlesSection />}
          {section === 'mercados' && <MarketsSection />}
          {section === 'idiomas' && <LanguagesSection />}
          {section === 'configuracoes' && <SettingsSection />}
          {section === 'status' && <SystemSection />}
        </main>
      </div>
    </div>
  );
}