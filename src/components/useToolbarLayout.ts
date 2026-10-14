import { useLayoutEffect, useRef, type RefObject } from 'react';

// ResizeObserver runs before paint. Apply geometry directly in that callback:
// scheduling React state here would leave one frame using the previous width.
export function useToolbarLayout(header: RefObject<HTMLElement | null>, tools: RefObject<HTMLDivElement | null>, right: RefObject<HTMLDivElement | null>, editor: unknown) {
  const measureRef = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    const element = header.current;
    if (!element || !tools.current || !right.current) return;
    const pill = tools.current.querySelector<HTMLElement>('.toolbar-pill')!;
    const fresh = element.querySelector<HTMLElement>('.new-button')!;
    const search = right.current.querySelector<HTMLElement>('.search-field')!;
    const measure = () => {
      const frame = element.getBoundingClientRect();
      const center = frame.width / 2, shareSpace = 52;
      const padding = parseFloat(getComputedStyle(element).paddingRight);
      const left = fresh.getBoundingClientRect().right - frame.left;
      const available = Math.max(40, 2 * Math.min(center - left - 8, frame.width - padding - center - shareSpace));
      const width = Math.min(pill.scrollWidth + 2, available);
      const rightAvailable = frame.width - padding - center - width / 2 - 8 - shareSpace;
      const wrapped = parseFloat(getComputedStyle(search).minWidth) > rightAvailable;
      const values = { '--tools-max-width': width, '--tools-width': width, '--toolbar-right-max': wrapped ? frame.width - padding * 2 : rightAvailable };
      for (const [key, value] of Object.entries(values)) {
        const px = `${Math.round(value * 100) / 100}px`;
        if (element.style.getPropertyValue(key) !== px) element.style.setProperty(key, px);
      }
      element.classList.toggle('toolbar-wrapped', wrapped);
    };
    measureRef.current = measure;
    const observer = new ResizeObserver(measure);
    // Observe the fixed workspace, not the controls whose sizes we change.
    // Observing those outputs creates ResizeObserver feedback loops.
    observer.observe(element.parentElement!);
    measure();
    return () => { observer.disconnect(); measureRef.current = () => undefined; };
  }, [header, tools, right, editor]);
  // Also measure synchronous changes to text, fonts, and sidebar visibility.
  useLayoutEffect(() => measureRef.current());
}
