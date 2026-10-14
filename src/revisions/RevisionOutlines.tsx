import { useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { t, useI18n } from '../i18n';
import { sectionTypes, sectionUrgency, type RevisionSection } from './model';

interface Box { key: string; id: string; name: string; state: 'today' | 'overdue'; x: number; y: number; width: number; height: number }

// Measure the editor's blocks; a separate overlay avoids rewriting or wrapping the document.
// Noncontiguous anchors form separate boxes, rather than enclosing unrelated paragraphs.
export function RevisionOutlines({ editor, sections, now, zoom, paused }: { editor: Editor | null; sections: RevisionSection[]; now: number; zoom: number; paused: boolean }) {
  const locale = useI18n();
  const layer = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed || paused || !sections.some(section => sectionUrgency(section, now) !== 'upcoming')) { setBoxes(previous => previous.length ? [] : previous); return; }
    const page = layer.current!.closest('.note-page') as HTMLElement;
    const bodyDom = editor.view.dom;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (editor.isDestroyed) return;
      const pageRect = page.getBoundingClientRect(), bodyRect = bodyDom.getBoundingClientRect();
      const scale = pageRect.width / page.clientWidth;
      if (!Number.isFinite(scale) || scale <= 0) return;
      const blocks: { ids: string[]; rect: DOMRect; dom: HTMLElement }[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (!sectionTypes.includes(node.type.name)) return;
        const dom = editor.view.nodeDOM(pos);
        if (!(dom instanceof HTMLElement)) return;
        // Empty paragraphs have no revision content. Atoms such as images still do.
        blocks.push({ dom, ids: node.textContent.trim() || node.isAtom ? node.attrs.revisionIds ?? [] : [], rect: dom.getBoundingClientRect() });
      });
      // When a complete list item, quote, or table belongs to a section, include its
      // padding and border too. Partial containers keep only their selected blocks.
      const containers = [...bodyDom.querySelectorAll<HTMLElement>('li,blockquote,table,.tableWrapper')].map(dom => {
        const inside = blocks.filter(block => dom.contains(block.dom));
        return { dom, rect: dom.getBoundingClientRect(), ids: inside.length ? inside[0].ids.filter(id => inside.every(block => block.ids.includes(id))) : [] };
      });
      const next: Box[] = [];
      for (const section of sections) {
        const state = sectionUrgency(section, now);
        if (state === 'upcoming') continue;
        let run: typeof blocks = [], index = 0;
        const finish = () => {
          if (!run.length) return;
          const rects = [...run.map(block => block.rect), ...containers.filter(container => container.ids.includes(section.id) && run.some(block => container.dom.contains(block.dom))).map(container => container.rect)];
          const top = Math.min(...rects.map(rect => rect.top)), bottom = Math.max(...rects.map(rect => rect.bottom));
          const left = Math.min(bodyRect.left, ...rects.map(rect => rect.left)), right = Math.max(bodyRect.right, ...rects.map(rect => rect.right));
          next.push({ key: `${section.id}-${index++}`, id: section.id, name: section.name, state, x: (left - pageRect.left) / scale - 8, y: (top - pageRect.top) / scale - 6, width: (right - left) / scale + 16, height: (bottom - top) / scale + 12 });
          run = [];
        };
        for (const block of blocks) { if (block.ids.includes(section.id)) run.push(block); else finish(); }
        finish();
      }
      setBoxes(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    const resize = new ResizeObserver(schedule); resize.observe(page); resize.observe(bodyDom);
    resize.observe(page.querySelector('.note-page-content')!);
    const mutations = new MutationObserver(schedule); mutations.observe(bodyDom, { childList: true, subtree: true, attributes: true, characterData: true });
    editor.on('transaction', schedule); window.addEventListener('resize', schedule); bodyDom.addEventListener('load', schedule, true);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); mutations.disconnect(); editor.off('transaction', schedule); window.removeEventListener('resize', schedule); bodyDom.removeEventListener('load', schedule, true); };
  }, [editor, sections, now, zoom, paused, locale]);
  return <div ref={layer} className="revision-outline-layer">{boxes.map(box => <div key={box.key} role="img" aria-label={t("Revision section {name}: {state}", { name: box.name, state: box.state === 'today' ? t("Due today") : t("Overdue") })} data-revision-section={box.id} data-revision-urgency={box.state} className={`revision-outline revision-${box.state}`} style={{ left: box.x, top: box.y, width: box.width, height: box.height }} />)}</div>;
}
