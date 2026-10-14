import { useLayoutEffect, useRef, useState } from 'react';

// Share one observer per scroll surface, rather than one per image/canvas.
const pools = new WeakMap<Element, { observer: IntersectionObserver; callbacks: Map<Element, (visible: boolean) => void> }>();
export function useViewportActivity<T extends HTMLElement>(once = false, enabled = true) {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useLayoutEffect(() => {
    const target = ref.current;
    if (!target || !enabled) return;
    if (!('IntersectionObserver' in window)) { setVisible(true); return; }
    const root = target.closest('.document-scroll') ?? document.documentElement;
    let pool = pools.get(root);
    if (!pool) {
      const callbacks = new Map<Element, (visible: boolean) => void>();
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting);
      }, { root: root === document.documentElement ? null : root, rootMargin: '600px' });
      pool = { observer, callbacks }; pools.set(root, pool);
    }
    const { observer, callbacks } = pool;
    callbacks.set(target, active => {
      setVisible(active);
      if (active && once) { observer.unobserve(target); callbacks.delete(target); }
    });
    observer.observe(target);
    return () => {
      observer.unobserve(target); callbacks.delete(target);
      if (!callbacks.size) { observer.disconnect(); if (pools.get(root) === pool) pools.delete(root); }
    };
  }, [once, enabled]);
  return { ref, active: enabled && visible };
}
