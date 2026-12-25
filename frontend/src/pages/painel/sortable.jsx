import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react';

/* Returns a copy of the list with the item at `from` moved to `to`. */
export function moveItem(list, from, to) {
  if (from === to) return list;
  if (from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

/*
 * State shared by the reorderable lists (product characteristics and spec
 * combo items):
 *
 *  - logical selection: any focused field (or a click on the row) marks the
 *    row as selected, with a visual highlight;
 *  - ↑/↓ arrows move the selected row;
 *  - dragging the handle (⋮⋮) repositions the row with the mouse.
 */
export function useRowOrder({ total, onMove }) {
  const [selected, setSelected] = useState(-1);
  const [dragging, setDragging] = useState(-1);
  const [dropTarget, setDropTarget] = useState(-1);

  useEffect(() => {
    setSelected((index) => (index >= total ? total - 1 : index));
    setDragging(-1);
    setDropTarget(-1);
  }, [total]);

  const move = useCallback(
    (from, to) => {
      if (from === to || from < 0 || to < 0 || from >= total || to >= total) return;
      onMove(from, to);
      setSelected(to);
    },
    [onMove, total]
  );

  const moveUp = (index) => move(index, index - 1);
  const moveDown = (index) => move(index, index + 1);

  const handleProps = (index) => ({
    draggable: true,
    title: 'Arraste para reordenar',
    onDragStart: (event) => {
      setDragging(index);
      setSelected(index);
      event.dataTransfer.effectAllowed = 'move';
      /* Firefox only starts the drag when there is data in dataTransfer. */
      try {
        event.dataTransfer.setData('text/plain', String(index));
      } catch {
        /* browser without dataTransfer */
      }
    },
    onDragEnd: () => {
      setDragging(-1);
      setDropTarget(-1);
    },
  });

  const rowProps = (index) => ({
    onFocus: () => setSelected(index),
    onMouseDown: () => setSelected(index),
    onDragOver: (event) => {
      if (dragging === -1) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      if (dropTarget !== index) setDropTarget(index);
    },
    onDrop: (event) => {
      if (dragging === -1) return;
      event.preventDefault();
      const from = dragging;
      setDragging(-1);
      setDropTarget(-1);
      if (from !== index) move(from, index);
    },
  });

  const rowClass = (index) => {
    const isSelected = selected === index;
    const isDropTarget = dragging !== -1 && dropTarget === index && dragging !== index;
    return [
      'rounded-lg border px-2 py-1.5 transition-colors',
      isSelected ? 'border-[#D4AF37] bg-[#D4AF37]/5' : 'border-transparent hover:border-neutral-800',
      dragging === index ? 'opacity-40' : '',
      isDropTarget ? 'border-t-2 border-t-[#D4AF37]' : '',
    ]
      .filter(Boolean)
      .join(' ');
  };

  return { selected, dragging, moveUp, moveDown, handleProps, rowProps, rowClass };
}

/* Drag handle (⋮⋮) — only it starts the drag, so fields stay usable. */
export function DragHandle({ order, index }) {
  return (
    <span
      {...order.handleProps(index)}
      aria-label="Arraste para reordenar"
      className="flex h-9 w-6 shrink-0 cursor-grab items-center justify-center text-neutral-600 transition hover:text-[#D4AF37] active:cursor-grabbing"
    >
      <GripVertical className="h-4 w-4" strokeWidth={1.9} />
    </span>
  );
}

/* ↑/↓ arrows, shown only on the row marked as selected. */
export function OrderArrows({ order, index, total }) {
  if (order.selected !== index) return null;
  return (
    <div className="flex shrink-0 flex-col gap-1">
      <button
        type="button"
        onClick={() => order.moveUp(index)}
        disabled={index === 0}
        title="Mover para cima"
        aria-label="Mover para cima"
        className="grid h-4 w-6 place-items-center rounded border border-neutral-700 text-neutral-300 transition hover:border-[#D4AF37] hover:text-[#D4AF37] disabled:opacity-30"
      >
        <ChevronUp className="h-3 w-3" strokeWidth={2.2} />
      </button>
      <button
        type="button"
        onClick={() => order.moveDown(index)}
        disabled={index >= total - 1}
        title="Mover para baixo"
        aria-label="Mover para baixo"
        className="grid h-4 w-6 place-items-center rounded border border-neutral-700 text-neutral-300 transition hover:border-[#D4AF37] hover:text-[#D4AF37] disabled:opacity-30"
      >
        <ChevronDown className="h-3 w-3" strokeWidth={2.2} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/*  Keyboard navigation across the grid (Key/Value columns × rows)            */
/* ------------------------------------------------------------------------- */

/*
 * Grid fields carry three attributes:
 *   data-cell="row:column"   (e.g. "2:1" = Value of the third row)
 *   data-total="N"           (number of rows)
 *   data-columns="M"         (number of columns)
 *
 *  ↑/↓ move to the same field in the row above/below;
 *  ←/→ switch between Key and Value when the caret is at the start/end of the
 *      text (or the field is empty), preserving normal text editing.
 */
export function useGridNavigation(containerRef) {
  const focusCell = useCallback(
    (row, column) => {
      const root = containerRef.current;
      if (!root) return false;
      const target = root.querySelector(`[data-cell="${row}:${column}"]`);
      if (!target) return false;
      target.focus();
      if (typeof target.setSelectionRange === 'function') {
        const end = (target.value || '').length;
        try {
          target.setSelectionRange(end, end);
        } catch {
          /* field without text selection */
        }
      }
      return true;
    },
    [containerRef]
  );

  const onKeyDown = useCallback(
    (event) => {
      const field = event.target?.closest?.('[data-cell]');
      if (!field) return;

      const [rowText, columnText] = String(field.dataset.cell || '').split(':');
      const row = Number(rowText);
      const column = Number(columnText);
      const total = Number(field.dataset.total || 0);
      const columns = Number(field.dataset.columns || 1);

      const value = field.value ?? '';
      const start = field.selectionStart ?? 0;
      const end = field.selectionEnd ?? 0;
      const isEmpty = !value;

      if (event.key === 'ArrowDown') {
        if (row + 1 < total && focusCell(row + 1, column)) event.preventDefault();
        return;
      }
      if (event.key === 'ArrowUp') {
        if (row > 0 && focusCell(row - 1, column)) event.preventDefault();
        return;
      }
      if (event.key === 'ArrowLeft') {
        const atStart = isEmpty || (start === 0 && end === 0);
        if (atStart && column > 0 && focusCell(row, column - 1)) event.preventDefault();
        return;
      }
      if (event.key === 'ArrowRight') {
        const atEnd = isEmpty || (start === value.length && end === value.length);
        if (atEnd && column < columns - 1 && focusCell(row, column + 1)) event.preventDefault();
      }
    },
    [focusCell]
  );

  return { onKeyDown, focusCell };
}