import { useDarkPaper, displayInkColor } from '../appearance';
import { t, useI18n, errorText } from '../i18n';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { Undo2, Redo2, Download, X, Trash2, Copy, Move, LoaderCircle, RotateCcw, Ruler, TextCursorInput } from 'lucide-react';
import { DrawingCanvas, useDrawingImage } from './DrawingCanvas';
import { MacPalette, TextInspector, brushes, type PaletteMenu } from './MacPalette';
import { constrain, createDrawing, defaultTextStyle, distance, DrawingHistory, hitsSelection, hitsStroke, inBounds, isShape, lassoSelect, rulerPoint, selectionBounds, translated, type Bounds, type Brush, type Drawing, type InkTool, type Point, type Shape, type Stroke, type TextStyle, type Tool } from './model';
import { drawingPng } from './render';
import { storage } from '../storage';

interface Props {
  editor: Editor;
  drawingId: string;
  draft: boolean;
  page: boolean;
  initial: Drawing;
  readOnly: boolean;
  onChange: (drawing: Drawing) => void;
  onClose: () => void;
  onExportBusy: (busy: boolean) => void;
  registerFlush: (flush: (() => void) | null) => void;
}

type Gesture = {
  kind: 'draw' | 'erase' | 'lasso' | 'move' | 'resize' | 'endpoint' | 'ruler-move' | 'ruler-rotate';
  start: Point; base: Drawing; stroke?: Stroke; points?: Point[];
  bounds?: Bounds; handle?: string; endpoint?: number; ids?: ReadonlySet<string>;
  ruler?: { x: number; y: number; angle: number };
};
const defaults: Record<InkTool, { width: number; opacity: number }> = {
  pen: { width: 3, opacity: 1 }, monoline: { width: 3, opacity: 1 }, marker: { width: 18, opacity: .35 }, pencil: { width: 3, opacity: 1 }, eraser: { width: 24, opacity: 1 },
  crayon: { width: 6, opacity: 1 }, fountain: { width: 5, opacity: 1 }, reed: { width: 6, opacity: 1 }, watercolor: { width: 28, opacity: .8 },
  line: { width: 3, opacity: 1 }, arrow: { width: 3, opacity: 1 }, rectangle: { width: 3, opacity: 1 }, roundedRectangle: { width: 3, opacity: 1 }, ellipse: { width: 3, opacity: 1 }, speechBubble: { width: 3, opacity: 1 }, star: { width: 3, opacity: 1 }, hexagon: { width: 3, opacity: 1 }, text: { width: 24, opacity: 1 },
};

export function DrawingEditor({ editor, drawingId, draft, page, initial, readOnly, onChange, onClose, onExportBusy, registerFlush }: Props) {
  useI18n();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [drawing, setDrawing] = useState(initial);
  const drawingRef = useRef(initial);
  const history = useRef(new DrawingHistory(initial));
  const [tool, setTool] = useState<Tool>('monoline');
  const [lastBrush, setLastBrush] = useState<Brush>('monoline');
  const [selectionMode, setSelectionMode] = useState<'box' | 'lasso'>('box');
  const [pickingColor, setPickingColor] = useState(false);
  const [writing, setWriting] = useState(false);
  const darkPaper = useDarkPaper();
  const [color, setColor] = useState('#222222');
  const [settings, setSettings] = useState(defaults);
  const [eraserMode, setEraserMode] = useState<'object' | 'pixel'>('object');
  const [menu, setMenu] = useState<PaletteMenu>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [lasso, setLasso] = useState<Point[]>([]);
  const [ruler, setRuler] = useState({ x: initial.width / 2, y: initial.height / 2, angle: -20 });
  const [rulerOn, setRulerOn] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const palette = useRef<HTMLDivElement>(null);
  const [revision, setRevision] = useState(0);
  const { image, loading: imageLoading, error: imageError } = useDrawingImage(initial.background);
  const current = tool === 'lasso' ? settings[lastBrush] : settings[tool];
  const selectedIds = useMemo(() => new Set(selected), [selected]);
  const selectedStrokes = useMemo(() => selectedIds.size ? drawing.strokes.filter(s => selectedIds.has(s.id)) : [], [drawing.strokes, selectedIds]);
  const bounds = useMemo(() => selectionBounds(selectedStrokes), [selectedStrokes]);
  const selectedText = selectedStrokes.length === 1 && selectedStrokes[0].tool === 'text' ? selectedStrokes[0] : null;
  const selectedLine = selectedStrokes.length === 1 && ['line', 'arrow'].includes(selectedStrokes[0].tool) ? selectedStrokes[0] : null;
  const canResize = selectedStrokes.length > 0 && selectedStrokes.every(stroke => isShape(stroke.tool));
  const drawable = !readOnly && !exporting && !writing;

  const extend = (next: Drawing) => {
    if (!next.background) {
      let bottom = next.height;
      for (const stroke of next.strokes) for (const p of stroke.points) bottom = Math.max(bottom, p.y + stroke.width + 32);
      if (bottom > next.height) next = { ...next, height: Math.ceil(bottom / 100) * 100 };
    }
    return next;
  };
  const preview = (next: Drawing) => { const expanded = page ? extend(next) : next; drawingRef.current = expanded; setDrawing(expanded); };
  const commit = (next: Drawing) => {
    next = extend(next); preview(next);
    if (history.current.commit(next)) { onChange(next); setRevision(value => value + 1); }
  };
  const undo = () => {
    finish(); commit(drawingRef.current);
    const previous = history.current.undo();
    if (previous) { preview(previous); onChange(previous); setSelected([]); setRevision(value => value + 1); }
  };
  const redo = () => {
    finish();
    const next = history.current.redo();
    if (next) { preview(next); onChange(next); setSelected([]); setRevision(value => value + 1); }
  };
  const done = () => { if (exporting) return; finish(); if (!readOnly) commit(drawingRef.current); onClose(); };

  function point(event: { clientX: number; clientY: number; pressure?: number; pointerType?: string }): Point {
    const rect = frame.current!.getBoundingClientRect();
    if (page) {
      const scale = rect.width / frame.current!.clientWidth;
      return { x: Math.round(((event.clientX - rect.left) / scale + (drawingRef.current.width - frame.current!.clientWidth) / 2) * 100) / 100,
        y: Math.round((event.clientY - rect.top) / scale * 100) / 100, pressure: event.pointerType === 'pen' && event.pressure ? event.pressure : .65 };
    }
    return { x: Math.round((event.clientX - rect.left) / rect.width * drawingRef.current.width * 100) / 100,
      y: Math.round((event.clientY - rect.top) / rect.width * drawingRef.current.width * 100) / 100,
      pressure: event.pointerType === 'pen' && event.pressure ? event.pressure : .65 };
  }

  function start(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drawable || event.button !== 0 || gesture.current) return;
    event.preventDefault(); frame.current!.focus({ preventScroll: true }); frame.current!.setPointerCapture(event.pointerId);
    setMenu(null);
    const base = pageBase(), p = point(event);
    if (pickingColor) {
      const canvas = frame.current!.querySelector('canvas')!;
      const pixel = canvas.getContext('2d')!.getImageData(Math.max(0, Math.min(canvas.width - 1, Math.round(p.x / base.width * canvas.width))), Math.max(0, Math.min(canvas.height - 1, Math.round(p.y / base.height * canvas.height))), 1, 1).data;
      chooseColor(pixel[3] ? `#${[pixel[0], pixel[1], pixel[2]].map(value => value.toString(16).padStart(2, '0')).join('')}` : '#ffffff'); setPickingColor(false); return;
    }
    if (tool === 'lasso') {
      if (bounds && inBounds(p, bounds, 8)) gesture.current = { kind: 'move', start: p, base, ids: selectedIds };
      else {
        const hit = [...base.strokes].reverse().find(stroke => hitsSelection(stroke, p));
        if (hit) { setSelected([hit.id]); gesture.current = { kind: 'move', start: p, base, ids: new Set([hit.id]) }; }
        else { gesture.current = { kind: 'lasso', start: p, base, points: [p] }; setSelected([]); setLasso([p]); }
      }
    } else if (tool === 'eraser' && eraserMode === 'object') {
      gesture.current = { kind: 'erase', start: p, base };
      preview({ ...base, strokes: base.strokes.filter(s => !hitsStroke(s, p, current.width / 2)) });
    } else if (tool === 'text') {
      const stroke: Stroke = { id: crypto.randomUUID(), tool: 'text', points: [p], color, width: current.width, opacity: current.opacity, text: t("Text") };
      commit({ ...base, strokes: [...base.strokes, stroke] }); setSelected([stroke.id]); setTool('lasso');
    } else {
      const first = rulerOn && !isShape(tool) ? rulerPoint(p, { ...ruler, pressure: 1 }, ruler.angle) : p;
      const stroke: Stroke = { id: crypto.randomUUID(), tool: tool as InkTool, points: [first], color, width: current.width, opacity: current.opacity };
      gesture.current = { kind: 'draw', start: first, base, stroke };
      setSelected([]); preview({ ...base, strokes: [...base.strokes, stroke] });
    }
  }

  function move(event: ReactPointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active) return;
    const p = point(event);
    if (active.kind === 'ruler-move') {
      setRuler({ ...active.ruler!, x: active.ruler!.x + p.x - active.start.x, y: active.ruler!.y + p.y - active.start.y });
    } else if (active.kind === 'ruler-rotate') {
      setRuler({ ...active.ruler!, angle: Math.round(Math.atan2(p.y - active.ruler!.y, p.x - active.ruler!.x) * 180 / Math.PI) });
    } else if (active.kind === 'move') {
      preview({ ...active.base, strokes: active.base.strokes.map(s => (active.ids ?? selectedIds).has(s.id) ? translated(s, p.x - active.start.x, p.y - active.start.y) : s) });
    } else if (active.kind === 'endpoint') {
      const stroke = active.stroke!, endpoint = active.endpoint!, other = stroke.points[1 - endpoint];
      const next = event.shiftKey ? constrain(other, p, false) : p;
      preview({ ...active.base, strokes: active.base.strokes.map(s => s.id === stroke.id ? { ...s, points: s.points.map((point, i) => i === endpoint ? next : point) } : s) });
    } else if (active.kind === 'resize') {
      const box = active.bounds!, handle = active.handle!;
      const dx = p.x - active.start.x, dy = p.y - active.start.y;
      let width = Math.max(12, box.width + (handle.includes('right') ? dx : handle.includes('left') ? -dx : 0));
      let height = Math.max(12, box.height + (handle.includes('bottom') ? dy : handle.includes('top') ? -dy : 0));
      if (event.shiftKey && handle.includes(' ') && box.width && box.height) {
        const scale = Math.max(width / box.width, height / box.height);
        width = box.width * scale; height = box.height * scale;
      }
      const x = handle.includes('left') ? box.x + box.width - width : box.x;
      const y = handle.includes('top') ? box.y + box.height - height : box.y;
      preview({ ...active.base, strokes: active.base.strokes.map(s => (active.ids ?? selectedIds).has(s.id) ? { ...s, points: s.points.map(point => ({ ...point, x: x + (point.x - box.x) * width / box.width, y: y + (point.y - box.y) * height / box.height })) } : s) });
    } else if (active.kind === 'erase') {
      const next = drawingRef.current;
      // Sample the eraser path so fast movements cannot skip thin strokes.
      const steps = Math.min(200, Math.max(1, Math.ceil(distance(active.start, p) / 4)));
      const samples = Array.from({ length: steps }, (_, i) => ({ ...p, x: active.start.x + (p.x - active.start.x) * (i + 1) / steps, y: active.start.y + (p.y - active.start.y) * (i + 1) / steps }));
      preview({ ...next, strokes: next.strokes.filter(s => !samples.some(sample => hitsStroke(s, sample, current.width / 2))) });
      active.start = p;
    } else if (active.kind === 'lasso') {
      if (selectionMode === 'box') active.points = [active.start, { ...p, y: active.start.y }, p, { ...p, x: active.start.x }];
      else if (distance(active.points!.at(-1)!, p) > 2) active.points!.push(p);
      setLasso([...active.points!]);
    } else if (active.stroke) {
      const stroke = active.stroke;
      let points: Point[];
      if (isShape(stroke.tool)) points = [active.start, event.shiftKey ? constrain(active.start, p, !['line', 'arrow'].includes(stroke.tool)) : p];
      else if (rulerOn) points = [active.start, rulerPoint(p, { ...ruler, pressure: 1 }, ruler.angle)];
      else {
        const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
        points = [...stroke.points];
        for (const sample of samples.length ? samples : [event.nativeEvent]) {
          const next = point(sample);
          if (distance(points.at(-1)!, next) >= .6 && points.length < 6000) points.push(next);
        }
      }
      active.stroke = { ...stroke, points };
      preview({ ...active.base, strokes: [...active.base.strokes, active.stroke] });
    }
  }

  function finish() {
    const active = gesture.current;
    if (!active) return;
    gesture.current = null;
    if (active.kind === 'lasso') { setSelected(lassoSelect(drawingRef.current.strokes, active.points!)); setLasso([]); }
    else if (!active.kind.startsWith('ruler')) commit(drawingRef.current);
  }

  const deleteSelection = () => {
    if (!drawable || !selected.length) return;
    finish();
    commit({ ...drawingRef.current, strokes: drawingRef.current.strokes.filter(s => !selectedIds.has(s.id)) });
    setSelected([]); setMenu(null); frame.current?.focus({ preventScroll: true });
  };
  const duplicateSelection = () => {
    const copies = drawingRef.current.strokes.filter(s => selectedIds.has(s.id)).map(s => ({ ...translated(s, 24, 24), id: crypto.randomUUID() }));
    commit({ ...drawingRef.current, strokes: [...drawingRef.current.strokes, ...copies] }); setSelected(copies.map(s => s.id));
  };
  const chooseColor = (next: string) => {
    setColor(next);
    if (selected.length) commit({ ...drawingRef.current, strokes: drawingRef.current.strokes.map(s => selectedIds.has(s.id) ? { ...s, color: next } : s) });
  };
  const chooseTool = (next: Tool) => {
    finish(); commit(drawingRef.current);
    setWriting(false); setTool(next); if (brushes.includes(next as Brush)) setLastBrush(next as Brush);
    if (next !== 'lasso') setSelected([]);
  };
  const changeOpacity = (opacity: number) => {
    setSettings(previous => ({ ...previous, [lastBrush]: { ...previous[lastBrush], opacity }, ...(tool !== 'lasso' ? { [tool]: { ...previous[tool], opacity } } : {}) }));
    if (selected.length) commit({ ...drawingRef.current, strokes: drawingRef.current.strokes.map(s => selectedIds.has(s.id) ? { ...s, opacity } : s) });
  };
  const addText = () => {
    finish(); setWriting(false); pageBase();
    const stroke: Stroke = { id: crypto.randomUUID(), tool: 'text', points: [visibleCenter()], color, width: 24, opacity: 1, text: t("Text"), textStyle: { ...defaultTextStyle } };
    commit({ ...drawingRef.current, strokes: [...drawingRef.current.strokes, stroke] }); setTool('lasso'); setSelected([stroke.id]); setMenu(null);
  };
  const addShape = (shape: Shape) => {
    finish(); setWriting(false);
    const base = pageBase(), center = visibleCenter(), offset = base.strokes.length % 5 * 12;
    const x = center.x + offset, y = center.y + offset;
    const line = shape === 'line' || shape === 'arrow';
    const wide = shape === 'roundedRectangle' || shape === 'speechBubble';
    const halfWidth = line || wide ? 110 : 90, halfHeight = line ? 55 : wide ? 75 : 90;
    const stroke: Stroke = { id: crypto.randomUUID(), tool: shape, points: [{ x: x - halfWidth, y: y - halfHeight, pressure: 1 }, { x: x + halfWidth, y: y + halfHeight, pressure: 1 }], color, width: settings[shape].width, opacity: settings[shape].opacity };
    commit({ ...base, strokes: [...base.strokes, stroke] }); setTool('lasso'); setSelected([stroke.id]); setMenu(null); frame.current?.focus();
  };
  function pageBase() {
    let base = drawingRef.current;
    if (page && frame.current && frame.current.clientWidth > base.width) {
      const width = Math.ceil(frame.current.clientWidth), shift = (width - base.width) / 2;
      base = { ...base, width, strokes: base.strokes.map(stroke => translated(stroke, shift, 0)) };
      preview(base);
    }
    return base;
  }
  function visibleCenter(): Point {
    if (!page || !frame.current) return { x: drawingRef.current.width / 2, y: drawingRef.current.height / 2, pressure: 1 };
    const viewport = editor.view.dom.closest('.document-scroll')!.getBoundingClientRect();
    return point({ clientX: viewport.left + viewport.width / 2, clientY: viewport.top + Math.max(80, (viewport.height - 90) / 2), pressure: 1 });
  }
  const changeTextStyle = (style: Partial<TextStyle>) => {
    commit({ ...drawingRef.current, strokes: drawingRef.current.strokes.map(s => selectedIds.has(s.id) && s.tool === 'text' ? { ...s, textStyle: { ...defaultTextStyle, ...s.textStyle, ...style } } : s) });
  };

  const exportPng = async () => {
    finish(); if (!readOnly) commit(drawingRef.current);
    setExporting(true); onExportBusy(true); setError('');
    try { await storage.exportDrawing(await drawingPng(drawingRef.current, image)); }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    finally { setExporting(false); onExportBusy(false); }
  };

  const actions = useRef({ finish, done, undo, redo, deleteSelection, flush: () => undefined as void });
  actions.current = { finish, done, undo, redo, deleteSelection, flush: () => { finish(); if (!readOnly) commit(drawingRef.current); } };
  const keyboard = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keyboard.current = event => {
    const inkFocused = frame.current?.contains(event.target as Node) || controls.current?.contains(event.target as Node);
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopImmediatePropagation();
      if (menu) { setMenu(null); frame.current?.focus({ preventScroll: true }); } else if (selected.length) { commit(drawingRef.current); setSelected([]); } else done();
    } else if (inkFocused && !typing && drawable) {
      if ((event.metaKey || event.ctrlKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
        event.preventDefault(); event.stopImmediatePropagation(); event.shiftKey || event.key.toLowerCase() === 'y' ? redo() : undo();
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault(); setTool('lasso'); setSelected(drawing.strokes.filter(s => s.tool !== 'eraser').map(s => s.id));
      } else if (selected.length && ['Backspace', 'Delete'].includes(event.key)) {
        event.preventDefault(); event.stopImmediatePropagation(); deleteSelection();
      } else if (selected.length && event.key.startsWith('Arrow')) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
        commit({ ...drawingRef.current, strokes: drawingRef.current.strokes.map(s => selectedIds.has(s.id) ? translated(s, dx, dy) : s) });
      }
    }
  };

  useEffect(() => {
    registerFlush(() => actions.current.flush());
    const key = (event: KeyboardEvent) => keyboard.current(event);
    const blur = () => { actions.current.finish(); };
    const outside = (event: PointerEvent) => { if (!palette.current?.contains(event.target as Node) && !frame.current?.contains(event.target as Node)) setMenu(null); };
    window.addEventListener('keydown', key, true); window.addEventListener('blur', blur); document.addEventListener('pointerdown', outside);
    return () => { registerFlush(null); window.removeEventListener('keydown', key, true); window.removeEventListener('blur', blur); document.removeEventListener('pointerdown', outside); };
  }, []);
  useLayoutEffect(() => {
    const scroll = editor.view.dom.closest('.document-scroll');
    if (!scroll) return;
    let anchor: HTMLElement | null = null;
    const locate = () => {
      const next = page ? scroll.querySelector<HTMLElement>('.note-page') : scroll.querySelector<HTMLElement>(`[data-drawing-id="${CSS.escape(drawingId)}"]`) ?? (draft ? scroll.querySelector<HTMLElement>('.document-bottom-space') : null);
      if (next !== anchor) { anchor?.classList.remove('ink-active'); anchor = next; anchor?.classList.add('ink-active'); setHost(next); }
    };
    locate();
    const observer = new MutationObserver(locate);
    observer.observe(scroll, { childList: true, subtree: true });
    return () => { observer.disconnect(); anchor?.classList.remove('ink-active'); };
  }, [editor, drawingId, draft, page]);
  useLayoutEffect(() => {
    if (!host || !page) return;
    host.style.setProperty('--active-ink-height', `${drawing.height}px`);
    return () => { host.style.removeProperty('--active-ink-height'); };
  }, [host, page, drawing.height]);
  useEffect(() => { if (host) frame.current?.focus({ preventScroll: true }); }, [host]);
  useEffect(() => {
    if (!selectedText || readOnly) return;
    const focus = requestAnimationFrame(() => { const input = frame.current?.querySelector<HTMLInputElement>('[data-ink-text-input]'); input?.focus({ preventScroll: true }); input?.select(); });
    return () => cancelAnimationFrame(focus);
  }, [selectedText?.id, readOnly]);

  const startRuler = (event: ReactPointerEvent<SVGGElement>, rotate = false) => {
    if (!drawable) return;
    event.stopPropagation(); event.preventDefault(); frame.current!.setPointerCapture(event.pointerId);
    gesture.current = { kind: rotate ? 'ruler-rotate' : 'ruler-move', start: point(event), base: drawingRef.current, ruler };
  };
  const startResize = (event: ReactPointerEvent<HTMLButtonElement>, handle: string, endpoint?: number) => {
    if (!drawable || !bounds) return;
    event.stopPropagation(); event.preventDefault(); frame.current!.focus(); frame.current!.setPointerCapture(event.pointerId); setMenu(null);
    gesture.current = { kind: endpoint === undefined ? 'resize' : 'endpoint', start: point(event), base: drawingRef.current, bounds, handle, endpoint, ids: selectedIds, stroke: selectedLine ?? undefined };
  };

  const inkSurface = (
      <div className={`drawing-stage ${page ? 'page-drawing-stage' : ''} ${writing ? 'writing' : ''}`} ref={frame} tabIndex={0} role="application" aria-label={t("Note ink")} data-stroke-count={drawing.strokes.length} data-tool={tool} data-coordinate-mode={page ? 'page' : 'inline'} data-world-width={drawing.width} data-world-height={drawing.height}
        style={{ aspectRatio: page ? undefined : `${drawing.width} / ${drawing.height}`, cursor: readOnly ? 'default' : tool === 'lasso' && selected.length ? 'move' : 'crosshair' }}
        onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
        <div className={page ? 'page-ink-world' : 'inline-ink-world'} style={page ? { width: drawing.width, height: drawing.height } : undefined}>
        <DrawingCanvas drawing={selectedText && !readOnly && !pickingColor ? { ...drawing, strokes: drawing.strokes.filter(stroke => stroke.id !== selectedText.id) } : drawing} image={image} transparent incremental className="markup-canvas" />
        {imageLoading && <div className="canvas-image-loading"><LoaderCircle className="spin" size={20} />{t("Loading image…")}</div>}
        <svg className="drawing-guides" viewBox={`0 0 ${drawing.width} ${drawing.height}`} aria-hidden="true">
          {lasso.length > 0 && <path d={`M${lasso.map(p => `${p.x},${p.y}`).join(' L')} Z`} fill="#3478f613" stroke="#3478f6" strokeWidth="1.5" strokeDasharray="5 4" />}
          {bounds && !selectedText && <rect x={bounds.x} y={bounds.y} width={bounds.width} height={bounds.height} fill="none" stroke="#0783ff" strokeWidth="1" />}
          {rulerOn && <g className="canvas-ruler" transform={`translate(${ruler.x} ${ruler.y}) rotate(${ruler.angle})`} onPointerDown={event => startRuler(event)}>
            <rect x="-490" y="-36" width="980" height="72" rx="7" fill="#e7e1d1" fillOpacity=".72" stroke="#bab3a0" strokeWidth="1" />
            {Array.from({ length: 97 }, (_, i) => <line key={i} x1={-480 + i * 10} x2={-480 + i * 10} y1="-36" y2={i % 10 === 0 ? -12 : i % 5 === 0 ? -18 : -25} stroke="#8f8879" strokeWidth=".8" />)}
            {Array.from({ length: 10 }, (_, i) => <text key={i} x={-480 + i * 100} y="8" textAnchor="middle" fontSize="12" fill="#8c8474">{i}</text>)}
            <text x="0" y="27" textAnchor="middle" fontSize="10" fill="#a29a88">{t("{angle}° · drag to move", { angle: ruler.angle })}</text>
            <g className="ruler-rotate-handle" onPointerDown={event => startRuler(event, true)}><circle cx="470" cy="0" r="13" fill="#fffdf7" stroke="#a9a18f" /><path d="M464-1a6 6 0 1 1 1 6M464-1l-1-5m1 5 5-1" fill="none" stroke="#8a816e" strokeWidth="1.5" /></g>
          </g>}
        </svg>
        {bounds && canResize && drawable && !pickingColor && (selectedLine ? selectedLine.points.map((p, i) => <button key={i} className="drawing-resize-handle" aria-label={t("Resize {end} of line", { end: t(i === 0 ? "start" : "end") })} style={{ left: `${p.x / drawing.width * 100}%`, top: `${p.y / drawing.height * 100}%`, cursor: 'crosshair' }} onPointerDown={event => startResize(event, '', i)} />) : [
          ['top left', 0, 0, 'nwse-resize'], ['top', .5, 0, 'ns-resize'], ['top right', 1, 0, 'nesw-resize'],
          ['left', 0, .5, 'ew-resize'], ['right', 1, .5, 'ew-resize'],
          ['bottom left', 0, 1, 'nesw-resize'], ['bottom', .5, 1, 'ns-resize'], ['bottom right', 1, 1, 'nwse-resize'],
        ].map(([handle, x, y, cursor]) => <button key={String(handle)} className="drawing-resize-handle" aria-label={t("Resize {handle}", { handle: t(String(handle)) })} title={t("Resize {handle} · Shift preserves proportions", { handle: t(String(handle)) })} style={{ left: `${(bounds.x + bounds.width * Number(x)) / drawing.width * 100}%`, top: `${(bounds.y + bounds.height * Number(y)) / drawing.height * 100}%`, cursor: String(cursor) }} onPointerDown={event => startResize(event, String(handle))} />))}
        {selectedText && bounds && !readOnly && !pickingColor && <>
          <div className="canvas-text-input" style={{ left: `${bounds.x / drawing.width * 100}%`, top: `${bounds.y / drawing.height * 100}%`, width: `${(bounds.width + 12) / drawing.width * 100}%`, height: `${bounds.height / drawing.height * 100}%` }} onPointerDown={event => event.stopPropagation()}>
            <input data-ink-text-input aria-label={t("Text content")} value={selectedText.text ?? ''} maxLength={240} style={{ fontFamily: selectedText.textStyle?.fontFamily ?? 'Helvetica', fontSize: selectedText.width * (page ? 1 : (frame.current?.clientWidth ?? drawing.width) / drawing.width), fontWeight: selectedText.textStyle?.bold ? 700 : 400, fontStyle: selectedText.textStyle?.italic ? 'italic' : 'normal', color: displayInkColor(selectedText.color, darkPaper && page), textAlign: selectedText.textStyle?.align ?? 'center', textDecoration: [selectedText.textStyle?.underline ? 'underline' : '', selectedText.textStyle?.strike ? 'line-through' : ''].filter(Boolean).join(' ') }} onChange={event => commit({ ...drawingRef.current, strokes: drawingRef.current.strokes.map(s => s.id === selectedText.id ? { ...s, text: event.target.value } : s) })} />
            <span className="text-selection-handle handle-left" /><span className="text-selection-handle handle-right" />
          </div>
          <div className="canvas-text-inspector-position" style={{ left: `${(bounds.x + bounds.width / 2) / drawing.width * 100}%`, top: `${(bounds.y + bounds.height + 22) / drawing.height * 100}%` }}><TextInspector stroke={selectedText} menu={menu} setMenu={setMenu} onColor={chooseColor} onStyle={changeTextStyle} onSize={width => commit({ ...drawingRef.current, strokes: drawingRef.current.strokes.map(s => s.id === selectedText.id ? { ...s, width } : s) })} /></div>
        </>}
        </div>
      </div>
  );

  return <>
    {host && createPortal(inkSurface, host)}
    <div className="inline-markup-controls" ref={controls} role="region" aria-label={t("Markup palette")} data-revision={revision}>
      {(error || imageError) && <div className="markup-error" role="alert">{errorText(error || imageError)}<button aria-label={t("Dismiss drawing error")} onClick={() => setError('')}><X size={14} /></button></div>}
      {selected.length > 0 && <div className="drawing-selection-controls" role="toolbar" aria-label={t("Drawing selection")}>
        <Move size={13} /><span>{t("{count} selected", { count: selected.length })}</span>
        <button className="icon-button" aria-label={t("Duplicate selection")} disabled={!drawable} onClick={duplicateSelection}><Copy size={15} /></button><button className="icon-button" aria-label={t("Delete selection")} title={t("Delete selected objects (Delete / Backspace)")} disabled={!drawable} onClick={deleteSelection}><Trash2 size={15} /></button><button className="icon-button" aria-label={t("Deselect drawing")} onClick={() => { commit(drawingRef.current); setSelected([]); }}><X size={15} /></button>
      </div>}
      {rulerOn && <div className="ruler-controls"><RotateCcw size={13} /><label>{t("Angle")} <input type="range" aria-label={t("Ruler angle")} min={-180} max={180} value={ruler.angle} onChange={event => setRuler({ ...ruler, angle: Number(event.target.value) })} /></label><span>{ruler.angle}°</span>{[0, 45, 90].map(angle => <button key={angle} onClick={() => setRuler({ ...ruler, angle })}>{angle}°</button>)}</div>}
      <div className="inline-markup-bottom">
        <div className="markup-auxiliary" role="toolbar" aria-label={t("Drawing actions")}>
          {page && !readOnly && <button className={`icon-button ${writing ? 'active' : ''}`} aria-label={t("Write in note")} aria-pressed={writing} title={t("Write in note — pick a drawing tool to draw again")} disabled={exporting} onClick={() => {
            finish(); setWriting(true); setSelected([]); setMenu(null);
            // The mounted editor can focus synchronously here. Tiptap's delayed
            // focus could restore its old selection after the next text click.
            editor.view.focus();
          }}><TextCursorInput size={17} /></button>}
          <button className="icon-button" aria-label={t("Undo drawing")} title={t("Undo (⌘Z / Ctrl+Z)")} disabled={!drawable || !history.current.past.length} onClick={undo}><Undo2 size={17} /></button>
          <button className="icon-button" aria-label={t("Redo drawing")} title={t("Redo (⌘Y / ⇧⌘Z / Ctrl+Y)")} disabled={!drawable || !history.current.future.length} onClick={redo}><Redo2 size={17} /></button>
          {!readOnly && <button className={`icon-button ${rulerOn ? 'active' : ''}`} aria-label={t("Ruler")} aria-pressed={rulerOn} title={t("Ruler")} disabled={!drawable} onClick={() => { finish(); setRulerOn(!rulerOn); setMenu(null); }}><Ruler size={17} /></button>}
          <button className="icon-button" aria-label={t("Export drawing as PNG")} title={t("Export PNG")} disabled={exporting || imageLoading || !!imageError} onClick={() => void exportPng()}>{exporting ? <LoaderCircle size={17} className="spin" /> : <Download size={17} />}</button>
        </div>
    {!readOnly && <div className="markup-palette-area" ref={palette}>
      <MacPalette brush={lastBrush} brushActive={!writing && tool !== 'lasso'} selection={!writing && tool === 'lasso'} selectionMode={selectionMode} color={selectedText?.color ?? color} width={settings[lastBrush].width} opacity={selectedText?.opacity ?? current.opacity} eraserMode={eraserMode} menu={menu} setMenu={setMenu} disabled={readOnly || exporting} hasStrokes={!!drawing.strokes.length}
        onBrush={chooseTool} onSelection={mode => { chooseTool('lasso'); setSelectionMode(mode); }} onColor={chooseColor}
        onWidth={width => setSettings(previous => ({ ...previous, [lastBrush]: { ...previous[lastBrush], width } }))} onOpacity={changeOpacity} onEraserMode={setEraserMode} onShape={addShape} onText={addText}
        onClear={() => { commit({ ...createDrawing(drawing.background), width: drawing.width, paper: drawing.paper, legacyIds: drawing.legacyIds }); setSelected([]); }} onEyedropper={() => { setWriting(false); setPickingColor(true); setMenu(null); }} />
    </div>}
        {readOnly && <button className="icon-button" aria-label={t("Close markup palette")} onClick={done} disabled={exporting}><X size={17} /></button>}
      </div>
      {pickingColor && <span className="inline-markup-hint">{t("Click the note to pick a color")}</span>}
    </div>
  </>;
}
