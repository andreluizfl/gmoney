import React, { useEffect, useMemo, useRef, useState } from 'react';

/* Time (ms) during which the typed sequence still counts as a search. */
const TYPE_RESET_MS = 900;

function fold(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/* Maps free text ('L', 'litro', 'kg') to the catalog code. */
export function resolveUnitCode(raw, groups = []) {
  const target = fold(raw);
  if (!target) return '';
  for (const group of groups || []) {
    for (const unit of group.units || []) {
      if (unit.code === raw) return unit.code;
      const label = fold(unit.label);
      if (
        fold(unit.code) === target ||
        fold(unit.symbol) === target ||
        label === target ||
        label.split(' ')[0] === target
      ) {
        return unit.code;
      }
    }
  }
  return '';
}

/*
 * Width is decided here: the collapsed field shows only the unit SYMBOL
 * (cm, L, gal, R$...). Any width class coming from the call site is dropped,
 * since it would widen the field again.
 */
function stripWidthClasses(className) {
  return String(className || '')
    .split(/\s+/)
    .filter((token) => token && !/^!?(min-)?w-/.test(token))
    .join(' ');
}

function Chevron({ open }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`h-3.5 w-3.5 shrink-0 text-neutral-500 transition-transform ${
        open ? 'rotate-180' : ''
      }`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/*
 * Match score of an item for the typed text:
 *   4 = the name starts with the text
 *   3 = the symbol starts with the text
 *   2 = some word of the name starts with the text
 *   1 = the name contains the text anywhere
 *   0 = no match
 */
function scoreMatch(entry, needle) {
  if (!needle) return 0;
  if (entry.label.startsWith(needle)) return 4;
  if (entry.symbol && entry.symbol.startsWith(needle)) return 3;
  if (entry.words.some((word) => word.startsWith(needle))) return 2;
  if (entry.label.includes(needle)) return 1;
  return 0;
}

/*
 * Unit combobox.
 *
 *  - collapsed field: unit SYMBOL only - the full name is never written in
 *    the closed field (it is what keeps the row narrow);
 *  - open list: full name + symbol, grouped by dimension;
 *  - typing: the typed sequence moves to the matching option (name or
 *    symbol), opening the list with the item highlighted; Enter confirms;
 *    repeating the same letter walks through the options starting with it.
 *
 * The whole list comes from the backend (code, symbol and label); no unit
 * table lives in the frontend.
 */
export default function UnitSelect({
  groups = [],
  value = '',
  onChange,
  className = '',
  title = 'Unidade de medida',
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const rootRef = useRef(null);
  const itemRefs = useRef(new Map());
  const typedRef = useRef({ text: '', at: 0 });

  const options = useMemo(
    () => (groups || []).filter((group) => (group.units || []).length > 0),
    [groups]
  );

  /* code -> { code, symbol, label, dimension } */
  const byCode = useMemo(() => {
    const map = new Map();
    options.forEach((group) => {
      (group.units || []).forEach((unit) => {
        map.set(unit.code, { ...unit, dimension: group.dimension });
      });
    });
    return map;
  }, [options]);

  /* Flat order (without the headers) for keyboard navigation and search. */
  const flatCodes = useMemo(() => {
    const list = [''];
    options.forEach((group) => {
      (group.units || []).forEach((unit) => list.push(unit.code));
    });
    return list;
  }, [options]);

  /* Normalized index of each item, in the same order as flatCodes. */
  const searchEntries = useMemo(
    () =>
      flatCodes.map((code) => {
        if (!code) {
          return { code: '', label: 'sem unidade', symbol: '', words: ['sem', 'unidade'] };
        }
        const unit = byCode.get(code);
        const label = fold(unit?.label || code);
        return {
          code,
          label,
          symbol: fold(unit?.symbol || ''),
          words: label.split(' ').filter(Boolean),
        };
      }),
    [flatCodes, byCode]
  );

  const current = value ? byCode.get(value) : null;

  /*
   * Trigger text: ONLY the symbol. When the catalog has no symbol for the
   * unit, the code is used (never the long name).
   */
  const triggerText = current ? String(current.symbol || current.code || '').trim() || '—' : '—';

  /* Tooltip keeps the long name, for symbols that are ambiguous on their own. */
  const triggerTitle = current
    ? `${current.label}${current.symbol ? ` (${current.symbol})` : ''}`
    : title;

  /* Closes on outside click. */
  useEffect(() => {
    if (!open) return undefined;
    const handle = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [open]);

  /* Keeps the active item visible in the list. */
  useEffect(() => {
    if (!open || active < 0) return;
    const code = flatCodes[active];
    const node = itemRefs.current.get(code);
    if (node && node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
  }, [open, active, flatCodes]);

  function openList() {
    if (disabled) return;
    const index = flatCodes.indexOf(value || '');
    setActive(index >= 0 ? index : 0);
    setOpen(true);
  }

  function closeList() {
    setOpen(false);
    setActive(-1);
    typedRef.current = { text: '', at: 0 };
  }

  function choose(code) {
    onChange?.(code);
    closeList();
  }

  /*
   * Best item for the typed text, scanning circularly from `from`, so the
   * same repeated letter walks through the options.
   */
  function findMatch(needle, from = 0) {
    const total = searchEntries.length;
    if (!total || !needle) return -1;

    const scores = searchEntries.map((entry) => scoreMatch(entry, needle));
    const best = Math.max(...scores);
    if (best <= 0) return -1;

    for (let step = 0; step < total; step += 1) {
      const index = (((from + step) % total) + total) % total;
      if (scores[index] === best) return index;
    }
    return -1;
  }

  /*
   * Incremental search: each printable character joins the buffer while
   * typing is fast (TYPE_RESET_MS). Returns true when it consumed the key.
   */
  function handleTypeAhead(event) {
    const { key } = event;
    if (!key || key.length !== 1) return false;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    /* Space with the list closed still opens it. */
    if (key === ' ' && !open) return false;

    event.preventDefault();

    const now = Date.now();
    const previous = typedRef.current;
    const continuing = now - previous.at < TYPE_RESET_MS;
    const text = continuing ? previous.text + key : key;
    typedRef.current = { text, at: now };

    /* 'lll' = cycle through the options starting with 'l'. */
    const repeated = /^(.)\1*$/.test(text);
    const needle = fold(repeated ? text[0] : text);
    if (!needle) return true;

    let from = 0;
    if (repeated) {
      from = active >= 0 ? active + 1 : 0;
    } else if (!continuing) {
      const currentIndex = flatCodes.indexOf(value || '');
      from = currentIndex >= 0 ? currentIndex : 0;
    }

    const found = findMatch(needle, from);
    if (found >= 0) {
      setActive(found);
      if (!open) setOpen(true);
    }
    return true;
  }

  function handleTriggerKeyDown(event) {
    if (handleTypeAhead(event)) return;

    if (event.key === 'Escape') {
      closeList();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openList();
        return;
      }
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => {
        const base = index < 0 ? 0 : index;
        return (base + delta + flatCodes.length) % flatCodes.length;
      });
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open && active >= 0) choose(flatCodes[active]);
      else if (open) closeList();
      else openList();
    }
  }

  function handleListKeyDown(event) {
    if (handleTypeAhead(event)) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeList();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % flatCodes.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index <= 0 ? flatCodes.length - 1 : index - 1));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const code = flatCodes[active];
      if (code !== undefined) choose(code);
    }
  }

  const triggerClass = [
    stripWidthClasses(className),
    'flex w-24 shrink-0 items-center justify-between gap-1 text-left',
    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
  ]
    .join(' ')
    .trim();

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => (open ? closeList() : openList())}
        onKeyDown={handleTriggerKeyDown}
        disabled={disabled}
        title={triggerTitle}
        aria-label={current ? `${title}: ${triggerTitle}` : title}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={triggerClass}
      >
        <span className="truncate text-sm">{triggerText}</span>
        <Chevron open={open} />
      </button>

      {open && (
        <div
          role="listbox"
          tabIndex={-1}
          aria-label={title}
          onKeyDown={handleListKeyDown}
          className="absolute right-0 z-50 mt-1 max-h-72 w-64 overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900 p-1 shadow-xl"
        >
          <button
            type="button"
            role="option"
            aria-selected={!value}
            ref={(node) => {
              if (node) itemRefs.current.set('', node);
              else itemRefs.current.delete('');
            }}
            onMouseEnter={() => setActive(0)}
            onClick={() => choose('')}
            className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm transition ${
              !value
                ? 'bg-[#D4AF37]/15 text-[#D4AF37]'
                : active === 0
                ? 'bg-neutral-800 text-neutral-100'
                : 'text-neutral-300 hover:bg-neutral-800'
            }`}
          >
            <span>Sem unidade</span>
            <span className="text-xs text-neutral-500">—</span>
          </button>

          {options.map((group) => (
            <div key={group.dimension}>
              <p className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
                {group.label}
              </p>
              {(group.units || []).map((unit) => {
                const index = flatCodes.indexOf(unit.code);
                const selected = unit.code === value;
                const highlighted = index === active;
                return (
                  <button
                    key={unit.code}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    ref={(node) => {
                      if (node) itemRefs.current.set(unit.code, node);
                      else itemRefs.current.delete(unit.code);
                    }}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(unit.code)}
                    className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm transition ${
                      selected
                        ? 'bg-[#D4AF37]/15 text-[#D4AF37]'
                        : highlighted
                        ? 'bg-neutral-800 text-neutral-100'
                        : 'text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    <span className="truncate">{unit.label}</span>
                    <span className="shrink-0 text-xs text-neutral-500">{unit.symbol}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}