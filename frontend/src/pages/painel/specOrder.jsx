import React, { useCallback, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

/* Reordenação de linhas de especificação.
   - arrastar pelo "grip" com o mouse (HTML5 drag and drop);
   - seleção lógica da linha: qualquer campo em foco seleciona a linha;
   - setas ↑ ↓ aparecem só na linha selecionada e movem a linha selecionada. */

export function useReorderableList(setItems) {
  const [selected, setSelected] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const fromRef = useRef(null);

  const move = useCallback(
    (from, to) => {
      setItems((list) => {
        if (
          from === to ||
          from < 0 ||
          to < 0 ||
          from >= list.length ||
          to >= list.length
        ) {
          return list;
        }
        const next = [...list];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return next;
      });
      setSelected((atual) => (atual === null ? null : to));
    },
    [setItems]
  );

  const select = useCallback((index) => setSelected(index), []);
  const clear = useCallback(() => setSelected(null), []);

  const moveSelected = useCallback(
    (delta) => {
      if (selected === null) return;
      move(selected, selected + delta);
    },
    [selected, move]
  );

  const gripProps = useCallback(
    (index) => ({
      draggable: true,
      onDragStart: (e) => {
        fromRef.current = index;
        setSelected(index);
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', String(index));
        } catch {
          /* navegador sem dataTransfer */
        }
      },
      onDragEnd: () => {
        fromRef.current = null;
        setDragOver(null);
      },
    }),
    []
  );

  const rowProps = useCallback(
    (index) => ({
      onDragOver: (e) => {
        if (fromRef.current === null || fromRef.current === index) return;
        e.preventDefault();
        if (dragOver !== index) setDragOver(index);
      },
      onDragLeave: () => setDragOver((v) => (v === index ? null : v)),
      onDrop: (e) => {
        e.preventDefault();
        const raw = fromRef.current ?? Number(e.dataTransfer.getData('text/plain'));
        fromRef.current = null;
        setDragOver(null);
        if (Number.isInteger(raw)) move(raw, index);
      },
    }),
    [dragOver, move]
  );

  return { selected, dragOver, select, clear, move, moveSelected, gripProps, rowProps };
}

export function ReorderGrip({ index, gripProps }) {
  return (
    <span
      {...gripProps(index)}
      title="Arraste para reordenar"
      aria-label="Arraste para reordenar"
      className="flex h-9 w-6 shrink-0 cursor-grab items-center justify-center rounded-lg border border-neutral-800 text-neutral-500 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37] active:cursor-grabbing"
    >
      <GripVertical className="h-4 w-4" strokeWidth={1.75} />
    </span>
  );
}

export function MoveButtons({ index, total, onMove }) {
  const btn =
    'grid h-8 w-7 place-items-center rounded-lg border border-neutral-700 text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37] disabled:opacity-30';
  return (
    <span className="flex shrink-0 gap-1">
      <button
        type="button"
        onClick={() => onMove(-1)}
        disabled={index <= 0}
        title="Mover para cima"
        aria-label="Mover para cima"
        className={btn}
      >
        <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      <button
        type="button"
        onClick={() => onMove(1)}
        disabled={index >= total - 1}
        title="Mover para baixo"
        aria-label="Mover para baixo"
        className={btn}
      >
        <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </span>
  );
}

export function rowCls(selected, isOver) {
  return [
    'rounded-lg border px-2 py-1.5 transition',
    selected ? 'border-[#D4AF37]/60 bg-[#D4AF37]/5' : 'border-transparent',
    isOver ? 'border-[#D4AF37] bg-[#D4AF37]/10' : '',
  ].join(' ');
}