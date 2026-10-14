import { t, useI18n, errorText } from '../i18n';
import { createContext, useContext } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type Editor, type NodeViewProps } from '@tiptap/react';
import { createDrawing, type Drawing } from './model';
import { useViewportActivity } from '../useViewportActivity';
import { DrawingCanvas, useDrawingImage } from './DrawingCanvas';

export interface DrawingSession { editor: Editor; id: string; drawing: Drawing; readOnly: boolean; draft?: boolean; page?: boolean }
export const DrawingContext = createContext<{ open: (session: DrawingSession) => void; readOnly: boolean; activeId?: string; pageActive?: boolean; migratedIds?: string[] }>({ open: () => undefined, readOnly: false });

function DrawingView({ node, editor, selected }: NodeViewProps) {
  useI18n();
  const { open, readOnly, activeId, pageActive, migratedIds } = useContext(DrawingContext);
  const drawing = node.attrs.document as Drawing;
  const onPage = !drawing.background && (pageActive || migratedIds?.includes(node.attrs.id));
  const { ref, active } = useViewportActivity<HTMLButtonElement>(true, !onPage);
  const { image, error } = useDrawingImage(drawing.background, active);
  return <NodeViewWrapper className={`drawing-node ${selected ? 'selected' : ''} ${activeId === node.attrs.id ? 'ink-active' : ''} ${onPage ? 'page-ink-spacer' : ''}`} data-drawing-id={node.attrs.id} data-revision-block={JSON.stringify(node.attrs.revisionIds ?? [])} contentEditable={false}>
    <button ref={ref} className="drawing-preview" aria-label={readOnly ? t("View drawing") : t("Edit drawing")} onClick={() => open({ editor, id: node.attrs.id, drawing, readOnly })}>
      <DrawingCanvas drawing={drawing} image={image} suspended={onPage || activeId === node.attrs.id} transparent role="img" aria-label={t("Drawing with {count} strokes", { count: drawing.strokes.filter(s => s.tool !== 'eraser').length })} style={{ aspectRatio: `${drawing.width} / ${drawing.height}` }} />
    </button>
    {error && <span className="attachment-error">{errorText(error)}</span>}
  </NodeViewWrapper>;
}

export const DrawingNode = Node.create({
  name: 'drawing', group: 'block', atom: true, draggable: true,
  addAttributes() { return { id: { default: '' }, document: { default: createDrawing(), rendered: false } }; },
  parseHTML() { return []; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-drawing': '' }), t("Drawing")]; },
  renderText() { return t("Drawing"); },
  addNodeView() { return ReactNodeViewRenderer(DrawingView); },
});
