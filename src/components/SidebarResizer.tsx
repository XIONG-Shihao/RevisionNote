import { useRef, useState } from 'react';
import { t } from '../i18n';

interface Props { width: number; min: number; max: number; onResize: (width: number) => void; onReset: () => void; onStart: () => void; }
export function SidebarResizer({ width, min, max, onResize, onReset, onStart }: Props) {
  const drag = useRef<{ pointer: number; x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  return <div className={`sidebar-resizer ${dragging ? 'dragging' : ''}`} role="separator" tabIndex={0}
    aria-label={t("Resize notes sidebar")} aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={width}
    title={t("Drag to resize sidebar; double-click to reset")}
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); onStart();
      drag.current = { pointer: event.pointerId, x: event.clientX, width };
      event.currentTarget.setPointerCapture(event.pointerId); setDragging(true);
    }}
    onPointerMove={event => { const start = drag.current; if (start?.pointer === event.pointerId) onResize(start.width + event.clientX - start.x); }}
    onPointerUp={event => { if (drag.current?.pointer === event.pointerId) { drag.current = null; setDragging(false); event.currentTarget.releasePointerCapture(event.pointerId); } }}
    onLostPointerCapture={() => { drag.current = null; setDragging(false); }}
    onDoubleClick={onReset}
    onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); onStart();
      onResize(event.key === 'Home' ? min : event.key === 'End' ? max : width + (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 30 : 10));
    }} />;
}
