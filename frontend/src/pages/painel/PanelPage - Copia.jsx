import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Head from '../../components/Head';
import { UNAUTHORIZED_EVENT } from '../../lib/api';
import { isAuthenticated, login, logout, fetchMe } from '../../lib/store';
import { inputCls, labelCls, btnGold } from './ui';
import ProductsSection from './ProductsSection';
import GiftsSection from './GiftsSection';
import CategoriesSection from './CategoriesSection';
import StoresSection from './StoresSection';
import ArticlesSection from './ArticlesSection';
import SystemSection from './SystemSection';

const SECTIONS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'produtos', label: 'Produtos' },
  { id: 'presentes', label: 'Presentes' },
  { id: 'categorias', label: 'Categorias' },
  { id: 'lojas', label: 'Lojas de afiliado' },
  { id: 'artigos', label: 'Artigos' },
  { id: 'sistema', label: 'Admin do Sistema' },
];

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
  const section = params.get('secao') || 'dashboard';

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

  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      <Head title="Painel - Gmoney Consultoria" />

      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-neutral-800 bg-neutral-900 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#D4AF37] text-sm font-black text-black">
            G
          </span>
          <div className="leading-tight">
            <p className="text-sm font-bold text-[#D4AF37]">Gmoney Consultoria</p>
            <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Painel Admin</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {user?.username && (
            <span className="hidden text-xs text-neutral-500 sm:inline">{user.username}</span>
          )}
          <Link to="/" className="text-sm text-neutral-400 transition-colors hover:text-white">
            Ver site →
          </Link>
          <button
            onClick={handleLogout}
            className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs text-neutral-300 transition-colors hover:bg-neutral-700"
          >
            Sair
          </button>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row">
        <aside className="lg:w-56 lg:shrink-0">
          <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                onClick={() => go(s.id)}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition ${
                  section === s.id
                    ? 'bg-[#D4AF37] font-semibold text-black'
                    : 'text-neutral-400 hover:bg-neutral-900 hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1">
          {section === 'dashboard' && <div className="min-h-[60vh]" aria-label="Dashboard vazio" />}
          {section === 'produtos' && <ProductsSection />}
          {section === 'presentes' && <GiftsSection />}
          {section === 'categorias' && <CategoriesSection />}
          {section === 'lojas' && <StoresSection />}
          {section === 'artigos' && <ArticlesSection />}
          {section === 'sistema' && <SystemSection />}
        </main>
      </div>
    </div>
  );
}