import { useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { t, useI18n } from '../i18n';
import { sectionUrgency, type RevisionSection } from './model';
import { completeContainers, outlineRuns, type OutlineBlock, type ContainerMembership } from './outline-runs';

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
      const due = new Map(sections.map(section => [section.id, { section, state: sectionUrgency(section, now) }] as const)
        .filter(([, item]) => item.state !== 'upcoming'));
      const blocks: OutlineBlock[] = [];
      const membership = new Map<Element, ContainerMembership>();
      // Resolve each DOM block directly. Calling view.nodeDOM for every block
      // repeatedly walks earlier siblings in ProseMirror's view tree.
      for (const dom of bodyDom.querySelectorAll<HTMLElement>('[data-revision-block]')) {
        const hasContent = dom.textContent?.trim() || dom.matches('.attachment-node,.drawing-node');
        const ids = new Set<string>(hasContent ? (JSON.parse(dom.dataset.revisionBlock!) as string[]).filter(id => due.has(id)) : []);
        const index = blocks.length;
        blocks.push({ ids, rect: dom.getBoundingClientRect() });
        membership.set(dom, { first: index, ids });
      }
      // When a complete list item, quote, or table belongs to a section, include its
      // padding and border too. Partial containers keep only their selected blocks.
      for (const [dom, container] of completeContainers(bodyDom, membership)) {
        const rect = dom.getBoundingClientRect();
        const extras = blocks[container.first].containers ??= new Map();
        for (const id of container.ids) {
          const rects = extras.get(id);
          if (rects) rects.push(rect); else extras.set(id, [rect]);
        }
      }
      const runs = outlineRuns(blocks);
      const next: Box[] = [];
      for (const { section, state } of due.values()) {
        if (state === 'upcoming') continue;
        (runs.get(section.id) ?? []).forEach((run, index) => {
          const left = Math.min(bodyRect.left, run.left), right = Math.max(bodyRect.right, run.right);
          next.push({ key: `${section.id}-${index}`, id: section.id, name: section.name, state, x: (left - pageRect.left) / scale - 8, y: (run.top - pageRect.top) / scale - 6, width: (right - left) / scale + 16, height: (run.bottom - run.top) / scale + 12 });
        });
      }
      setBoxes(previous => previous.length === next.length && previous.every((box, i) => {
        const other = next[i];
        return box.key === other.key && box.name === other.name && box.state === other.state
          && box.x === other.x && box.y === other.y && box.width === other.width && box.height === other.height;
      }) ? previous : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    const resize = new ResizeObserver(schedule); resize.observe(page); resize.observe(bodyDom);
    resize.observe(page.querySelector('.note-page-content')!);
    const mutations = new MutationObserver(records => {
      // Editor props reapply identical DOM attributes on cursor transactions.
      // Only a real DOM change can alter the measured outline geometry.
      if (records.some(record => record.type !== 'attributes' || record.oldValue !== (record.target as Element).getAttribute(record.attributeName!))) schedule();
    });
    mutations.observe(bodyDom, { childList: true, subtree: true, attributes: true, attributeOldValue: true, characterData: true });
    const transaction = ({ transaction }: { transaction: import('@tiptap/pm/state').Transaction }) => { if (transaction.docChanged) schedule(); };
    editor.on('transaction', transaction); window.addEventListener('resize', schedule); bodyDom.addEventListener('load', schedule, true);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); mutations.disconnect(); editor.off('transaction', transaction); window.removeEventListener('resize', schedule); bodyDom.removeEventListener('load', schedule, true); };
  }, [editor, sections, now, zoom, paused, locale]);
  return <div ref={layer} className="revision-outline-layer">{boxes.map(box => <div key={box.key} role="img" aria-label={t("Revision section {name}: {state}", { name: box.name, state: box.state === 'today' ? t("Due today") : t("Overdue") })} data-revision-section={box.id} data-revision-urgency={box.state} className={`revision-outline revision-${box.state}`} style={{ left: box.x, top: box.y, width: box.width, height: box.height }} />)}</div>;
}
