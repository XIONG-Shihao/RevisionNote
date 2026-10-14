import { t, useI18n } from '../i18n';
import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import { DrawingCanvas } from './DrawingCanvas';
import { createDrawing, type Drawing } from './model';

// Ink belongs to the document, but does not take a place in its text flow.
export const PageInk = Extension.create({
  name: 'pageInk',
  addGlobalAttributes() {
    return [{ types: ['doc'], attributes: { pageInk: { default: null, rendered: false } } }];
  },
});

export function preparePageInk(editor: Editor): Drawing {
  const saved = editor.state.doc.attrs.pageInk as Drawing | null;
  const page = editor.view.dom.closest('.note-page') as HTMLElement;
  const pageRect = page.getBoundingClientRect();
  const pageScale = pageRect.width / page.clientWidth;
  const width = Math.max(saved?.width ?? 1000, page.clientWidth);
  const shift = (width - (saved?.width ?? width)) / 2;
  const drawing: Drawing = saved ? { ...saved, width, strokes: shift === 0 ? saved.strokes : saved.strokes.map(stroke => ({ ...stroke, points: stroke.points.map(p => ({ ...p, x: p.x + shift })) })) } : { ...createDrawing(), width };
  const migrated = new Set(drawing.legacyIds ?? []);
  const strokes = [...drawing.strokes];
  let height = drawing.height;
  // Old inline drawings keep their space, while their editable ink is projected
  // into the same page coordinates. A view-only session never writes this conversion.
  editor.state.doc.descendants(node => {
    if (node.type.name !== 'drawing' || node.attrs.document.background || migrated.has(node.attrs.id)) return;
    const element = page.querySelector<HTMLElement>(`[data-drawing-id="${CSS.escape(node.attrs.id)}"]`);
    if (!element) return;
    const rect = element.getBoundingClientRect(), old = node.attrs.document as Drawing;
    const scale = rect.width / pageScale / old.width;
    const x = (rect.left - pageRect.left) / pageScale + (width - page.clientWidth) / 2, y = (rect.top - pageRect.top) / pageScale;
    strokes.push(...old.strokes.map(stroke => ({ ...stroke, width: stroke.width * scale, points: stroke.points.map(p => ({ ...p, x: x + p.x * scale, y: y + p.y * scale })) })));
    height = Math.max(height, Math.ceil(y + old.height * scale));
    migrated.add(node.attrs.id);
  });
  return { ...drawing, strokes, height, legacyIds: [...migrated] };
}

export function PageInkPreview({ drawing, suspended = false }: { drawing: Drawing; suspended?: boolean }) {
  useI18n();
  return <div className="page-ink-preview" aria-hidden={drawing.strokes.length ? undefined : true}>
    <div className="page-ink-world" style={{ width: drawing.width, height: drawing.height }}>
      <DrawingCanvas drawing={drawing} suspended={suspended} transparent role="img" aria-label={t("Drawing with {count} strokes", { count: drawing.strokes.filter(s => s.tool !== 'eraser').length })} style={{ width: drawing.width, height: drawing.height }} />
    </div>
  </div>;
}
