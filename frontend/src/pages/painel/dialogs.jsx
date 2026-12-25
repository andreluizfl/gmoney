import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { Modal, btnGhost, inputCls, labelCls, ErrorBox } from './ui';

/* -------------------------------------------------------------------------- */
/*  Shared buttons and tones                                                  */
/* -------------------------------------------------------------------------- */

const BTN_BASE =
  'rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed';

const TONES = {
  danger: {
    box: 'border-red-900/60 bg-red-950/30',
    icon: 'border-red-900 bg-red-950/60 text-red-400',
    button: `bg-red-600 text-white hover:bg-red-500 ${BTN_BASE}`,
    Icon: AlertTriangle,
  },
  warning: {
    box: 'border-yellow-900/60 bg-yellow-950/20',
    icon: 'border-yellow-900 bg-yellow-950/40 text-yellow-400',
    button: `bg-[#D4AF37] text-black hover:bg-[#e6c352] ${BTN_BASE}`,
    Icon: AlertTriangle,
  },
};

const ALERT_TONES = {
  info: {
    box: 'border-neutral-700 bg-neutral-900/60',
    icon: 'border-neutral-700 bg-neutral-800 text-[#D4AF37]',
    Icon: Info,
  },
  success: {
    box: 'border-green-900/60 bg-green-950/30',
    icon: 'border-green-900 bg-green-950/50 text-green-400',
    Icon: CheckCircle2,
  },
  warning: {
    box: 'border-yellow-900/60 bg-yellow-950/20',
    icon: 'border-yellow-900 bg-yellow-950/40 text-yellow-400',
    Icon: AlertTriangle,
  },
  error: {
    box: 'border-red-900/60 bg-red-950/30',
    icon: 'border-red-900 bg-red-950/60 text-red-400',
    Icon: XCircle,
  },
};

/* Esc closes any dialog, unless the action is already running. */
function useEscape(onClose, enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (event) => event.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, enabled]);
}

/* -------------------------------------------------------------------------- */
/*  ConfirmDialog — decision with consequences (delete, disable, remove)      */
/* -------------------------------------------------------------------------- */

export function ConfirmDialog({
  title,
  message,
  detail,
  confirmLabel = 'Confirmar',
  busyLabel = 'Processando...',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}) {
  const toneStyles = TONES[tone] || TONES.danger;
  const Icon = toneStyles.Icon;

  useEscape(onCancel, !busy);

  return (
    <Modal title={title} onClose={busy ? () => {} : onCancel}>
      <div className="space-y-4">
        <div className={`flex items-start gap-3 rounded-xl border p-4 ${toneStyles.box}`}>
          <span
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border ${toneStyles.icon}`}
          >
            <Icon className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <p className="text-sm text-neutral-200">{message}</p>
            {detail && <p className="mt-1 text-xs leading-relaxed text-neutral-500">{detail}</p>}
          </div>
        </div>

        <ErrorBox error={error} />

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onCancel} disabled={busy} className={btnGhost}>
            {cancelLabel}
          </button>
          <button type="button" onClick={onConfirm} disabled={busy} className={toneStyles.button}>
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*  AlertDialog — notice without a decision (error, success, information)     */
/* -------------------------------------------------------------------------- */

export function AlertDialog({
  title,
  message,
  detail,
  buttonLabel = 'Entendi',
  tone = 'info',
  error = null,
  onClose,
}) {
  const toneStyles = ALERT_TONES[tone] || ALERT_TONES.info;
  const Icon = toneStyles.Icon;

  useEscape(onClose);

  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-4">
        <div className={`flex items-start gap-3 rounded-xl border p-4 ${toneStyles.box}`}>
          <span
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border ${toneStyles.icon}`}
          >
            <Icon className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <p className="text-sm text-neutral-200">{message}</p>
            {detail && <p className="mt-1 text-xs leading-relaxed text-neutral-500">{detail}</p>}
          </div>
        </div>

        <ErrorBox error={error} />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className={`${BTN_BASE} bg-[#D4AF37] text-black hover:bg-[#e6c352]`}
          >
            {buttonLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*  PromptDialog — asks the user for a text (reason, name, confirmation)      */
/* -------------------------------------------------------------------------- */

export function PromptDialog({
  title,
  message,
  detail,
  label,
  placeholder = '',
  initialValue = '',
  inputType = 'text',
  confirmLabel = 'Confirmar',
  busyLabel = 'Enviando...',
  cancelLabel = 'Cancelar',
  busy = false,
  error = null,
  validate,
  onConfirm,
  onCancel,
}) {
  const [value, setValue] = useState(initialValue || '');
  const [localError, setLocalError] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select?.();
  }, []);

  useEscape(onCancel, !busy);

  function submit(event) {
    event?.preventDefault?.();
    /* Do not let the submit event bubble up to a parent <form> (for example
       the product form that opens this dialog on top). Without this, saving
       the combo also triggered the product save and closed the modal — it
       looked like a page refresh. */
    event?.stopPropagation?.();
    if (busy) return;
    const problem = validate?.(value);
    if (problem) {
      setLocalError(problem);
      return;
    }
    setLocalError(null);
    onConfirm?.(value);
  }

  const dialog = (
    <Modal title={title} onClose={busy ? () => {} : onCancel}>
      <form
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
        data-prompt-dialog="true"
        className="space-y-4"
      >
        {message && <p className="text-sm text-neutral-300">{message}</p>}
        {detail && <p className="text-xs leading-relaxed text-neutral-500">{detail}</p>}

        <div>
          {label && <label className={labelCls}>{label}</label>}
          <input
            ref={inputRef}
            type={inputType}
            className={inputCls}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder={placeholder}
          />
          {localError && <p className="mt-1 text-xs text-red-400">{localError}</p>}
        </div>

        <ErrorBox error={error} />

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onCancel} disabled={busy} className={btnGhost}>
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={busy}
            className={`${BTN_BASE} bg-[#D4AF37] text-black hover:bg-[#e6c352]`}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );

  /* Portal: the dialog leaves the tree of the form that opened it. */
  if (typeof document === 'undefined') return dialog;
  return createPortal(dialog, document.body);
}