import React, { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

/* Aviso flutuante do painel: fica acima do modal (z-[60]) e só sai quando o
   usuário fecha (erros) ou depois de alguns segundos (sucesso). */
const TONS = {
  error: {
    box: 'border-red-900 bg-red-950/95',
    icon: 'text-red-400',
    Icon: AlertTriangle,
  },
  success: {
    box: 'border-green-800 bg-green-950/95',
    icon: 'text-green-400',
    Icon: CheckCircle2,
  },
  info: {
    box: 'border-[#D4AF37]/50 bg-neutral-900/95',
    icon: 'text-[#D4AF37]',
    Icon: Info,
  },
};

function textoDe(message) {
  if (!message) return '';
  if (typeof message === 'string') return message;
  if (typeof message === 'object' && message.message) return message.message;
  return String(message);
}

export function Toast({ tone = 'error', title, message, onClose, autoCloseMs = 0 }) {
  const t = TONS[tone] || TONS.error;
  const Icon = t.Icon;
  const fecharRef = useRef(onClose);
  fecharRef.current = onClose;

  useEffect(() => {
    if (!autoCloseMs) return undefined;
    const timer = setTimeout(() => fecharRef.current?.(), autoCloseMs);
    return () => clearTimeout(timer);
  }, [autoCloseMs]);

  const texto = textoDe(message);
  if (!title && !texto) return null;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      /* área de transferência bloqueada pelo navegador */
    }
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`fixed right-4 top-4 z-[60] w-[min(26rem,calc(100vw-2rem))] rounded-xl border p-4 shadow-2xl backdrop-blur ${t.box}`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${t.icon}`} strokeWidth={1.9} />
        <div className="min-w-0 flex-1">
          {title && <p className="text-sm font-semibold text-white">{title}</p>}
          {texto && (
            <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-line break-words text-xs leading-relaxed text-neutral-200">
              {texto}
            </p>
          )}
          {tone === 'error' && texto && (
            <button
              type="button"
              onClick={copiar}
              className="mt-2 rounded-lg border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
            >
              Copiar mensagem
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar aviso"
          className="rounded-lg p-1 text-white opacity-60 transition hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export default Toast;