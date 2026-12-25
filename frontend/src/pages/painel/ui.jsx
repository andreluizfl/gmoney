import React, { useEffect, useRef } from 'react';

export const inputCls =
  'w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none';
export const labelCls = 'mb-1 block text-xs text-neutral-400';
export const btnGold =
  'rounded-lg bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-[#e6c352] disabled:opacity-60';
export const btnGhost =
  'rounded-lg border border-neutral-700 px-4 py-2 text-sm text-neutral-300 transition-colors hover:bg-neutral-800';
export const btnDanger =
  'rounded-lg border border-red-900 px-3 py-1.5 text-xs text-red-300 transition-colors hover:bg-red-950/60';

/* Action button inside the header of a form section. */
export const btnSection =
  'inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/50 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] transition hover:bg-[#D4AF37] hover:text-black disabled:opacity-40';

/*
 * Pilha dos modais abertos no painel. O Esc fecha apenas o modal do topo —
 * um diálogo aberto por cima de um formulário não fecha os dois de uma vez.
 */
const modalStack = [];

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const top = modalStack[modalStack.length - 1];
    if (top) top();
  });
}

/*
 * Regra do painel: o clique no fundo escurecido não fecha o modal (missclick
 * não descarta o formulário). Fecham apenas o botão "Fechar ✕" (canto superior
 * direito) e a tecla Esc.
 */
export function Modal({ title, onClose, children, wide = false }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const entry = () => closeRef.current?.();
    modalStack.push(entry);
    return () => {
      const index = modalStack.indexOf(entry);
      if (index >= 0) modalStack.splice(index, 1);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 sm:p-8">
      <div
        className={`w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} rounded-xl border border-neutral-800 bg-neutral-900 p-6`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-white">{title}</h3>
          <button type="button" onClick={onClose} className="text-sm text-neutral-400 hover:text-white">
            Fechar ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function SectionHeader({ title, subtitle, action }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-xl font-bold text-white">{title}</h2>
        {subtitle && <p className="text-xs text-neutral-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/*
 * Form section: readable title, visual delimiter (border + gold bar) and an
 * action slot on the right — that is where "Adicionar imagens",
 * "Adicionar característica" and "Adicionar link" live.
 *
 * `count` is an optional badge (e.g. "0/8", "12 característica(s)") shown next
 * to the title, so it does not get lost in the middle of the text.
 */
export function FormSection({ title, count, hint, action, children }) {
  return (
    <section className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-4 sm:p-5">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-neutral-800 pb-3">
        <div className="min-w-0">
          <h4 className="flex flex-wrap items-center gap-2 text-base font-bold text-white">
            <span aria-hidden className="h-4 w-1 shrink-0 rounded bg-[#D4AF37]" />
            {title}
            {count ? (
              <span className="rounded-full border border-neutral-700 bg-neutral-950 px-2 py-0.5 text-[11px] font-semibold text-neutral-300">
                {count}
              </span>
            ) : null}
          </h4>
          {hint && <p className="mt-1 text-xs leading-relaxed text-neutral-500">{hint}</p>}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </header>
      {children}
    </section>
  );
}

export function ErrorBox({ error }) {
  if (!error) return null;
  const status = typeof error === 'object' ? error.status : undefined;
  const message = typeof error === 'string' ? error : error.message;
  const pending = status === 404 || status === 405;
  return (
    <div className="rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-300">
      {pending ? `Endpoint não encontrado (${status}): ${message}` : message}
    </div>
  );
}

export function PendingEndpoint({ path, expected }) {
  return (
    <div className="rounded-xl border border-yellow-900/60 bg-yellow-950/20 p-5">
      <h3 className="text-sm font-semibold text-yellow-300">Endpoint pendente no backend</h3>
      <p className="mt-2 text-xs leading-relaxed text-neutral-400">
        O painel chama <code className="text-[#D4AF37]">{path}</code>, que ainda não existe na API
        Django. Esta seção é ativada automaticamente quando o endpoint começar a responder.
      </p>

      {expected?.length > 0 && (
        <>
          <p className="mt-4 text-xs uppercase tracking-wider text-neutral-500">
            Campos esperados no JSON
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {expected.map((field) => (
              <li
                key={field}
                className="rounded border border-neutral-800 bg-neutral-950 px-2 py-0.5 font-mono text-[11px] text-neutral-300"
              >
                {field}
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="mt-4 text-xs text-neutral-500">
        Registro do contrato em <code>docs/api-pendentes.md</code> (no frontend).
      </p>
    </div>
  );
}