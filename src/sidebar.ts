import { useEffect, useState } from 'react';

export const SIDEBAR_WIDTH_KEY = 'revision-notes-sidebar-width';
export const MIN_SIDEBAR_WIDTH = 240;
export const MAX_SIDEBAR_WIDTH = 440;
const MIN_WORKSPACE_WIDTH = 470;
function readWidth(): number | null {
  try {
    const stored = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    const width = stored === null ? NaN : Number(stored);
    return Number.isFinite(width) ? Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, width)) : null;
  } catch { return null; }
}
export function useSidebarWidth() {
  const [preferred, setPreferred] = useState(readWidth);
  const [viewport, setViewport] = useState(window.innerWidth);
  useEffect(() => {
    const resize = () => setViewport(window.innerWidth);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const max = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, viewport - MIN_WORKSPACE_WIDTH));
  const defaultWidth = viewport >= 1500 ? 310 : viewport > 1050 ? 286 : 252;
  const width = Math.min(max, preferred ?? defaultWidth);
  const setWidth = (value: number) => {
    const next = Math.round(Math.max(MIN_SIDEBAR_WIDTH, Math.min(max, value)));
    setPreferred(next);
    try { localStorage.setItem(SIDEBAR_WIDTH_KEY, String(next)); } catch { /* Notes save independently. */ }
  };
  const reset = () => {
    setPreferred(null);
    try { localStorage.removeItem(SIDEBAR_WIDTH_KEY); } catch { /* Preferences are optional. */ }
  };
  return { width, min: MIN_SIDEBAR_WIDTH, max, setWidth, reset };
}
