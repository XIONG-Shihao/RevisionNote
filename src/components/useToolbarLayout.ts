import { useLayoutEffect, useState, type RefObject } from 'react';

// Center on the visible paper, even with a resized sidebar or revision panel.
// If the right-hand controls would overlap it, give them their own row.
export function useToolbarLayout(header: RefObject<HTMLElement | null>, tools: RefObject<HTMLDivElement | null>, right: RefObject<HTMLDivElement | null>, editor: unknown) {
  const [layout, setLayout] = useState({ center: 0, width: 300, rightWidth: 340, wrapped: false });
  useLayoutEffect(() => {
    const element = header.current;
    if (!element || !tools.current || !right.current) return;
    const workspace = element.closest('.workspace')!;
    const paper = workspace.querySelector('.document-scroll');
    const pill = tools.current.querySelector<HTMLElement>('.toolbar-pill')!;
    const fresh = element.querySelector<HTMLElement>('.new-button')!;
    const reading = right.current.querySelector<HTMLElement>('.note-reading-controls')!;
    const search = right.current.querySelector<HTMLElement>('.search-field')!;
    const measure = () => {
      const frame = element.getBoundingClientRect();
      const body = paper?.getBoundingClientRect() ?? frame;
      const center = body.left + body.width / 2 - frame.left;
      const padding = parseFloat(getComputedStyle(element).paddingRight);
      const left = fresh.getBoundingClientRect().right - frame.left;
      const available = Math.max(40, 2 * Math.min(center - left - 8, frame.width - padding - center));
      const width = Math.min(pill.scrollWidth + 2, available);
      const rightAvailable = frame.width - padding - center - width / 2 - 8;
      const rightMinimum = reading.getBoundingClientRect().width + parseFloat(getComputedStyle(right.current!).columnGap) + parseFloat(getComputedStyle(search).minWidth);
      const wrapped = rightMinimum > rightAvailable;
      const rightWidth = wrapped ? frame.width - padding * 2 : rightAvailable;
      const next = { center: Math.round(center * 100) / 100, width: Math.round(width * 100) / 100, rightWidth: Math.round(rightWidth * 100) / 100, wrapped };
      setLayout(previous => previous.center === next.center && previous.width === next.width && previous.rightWidth === next.rightWidth && previous.wrapped === next.wrapped ? previous : next);
    };
    const observer = new ResizeObserver(measure);
    [element, pill, right.current, fresh, paper, reading, search].forEach(target => { if (target) observer.observe(target); });
    measure();
    return () => observer.disconnect();
  }, [header, tools, right, editor]);
  return layout;
}
