import { useEffect, useState } from 'react';

export const ZOOM_KEY = 'revision-notes-zoom';
export const MIN_ZOOM = 50, MAX_ZOOM = 250;
export function initialZoom() {
  try {
    const value = Number(localStorage.getItem(ZOOM_KEY));
    if (Number.isFinite(value) && value >= MIN_ZOOM && value <= MAX_ZOOM) return Math.round(value);
  } catch { /* Preferences are optional. */ }
  return 100;
}
export function saveZoom(value: number) {
  try { localStorage.setItem(ZOOM_KEY, String(value)); } catch { /* Note persistence is independent. */ }
}

// CSS system fonts and logical pixels already account for OS display scaling.
// Multiplying this baseline by devicePixelRatio would double-scale Retina text.
export function useSystemNoteFont() {
  const [font, setFont] = useState({ size: '16px', family: '-apple-system, BlinkMacSystemFont, sans-serif' });
  useEffect(() => {
    const probe = document.createElement('span');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'font:message-box;position:absolute;visibility:hidden;pointer-events:none;';
    document.body.append(probe);
    const measure = () => {
      const style = getComputedStyle(probe);
      const size = parseFloat(style.fontSize);
      if (Number.isFinite(size) && size > 0) setFont(previous => previous.size === style.fontSize && previous.family === style.fontFamily ? previous : { size: style.fontSize, family: style.fontFamily });
    };
    measure(); window.addEventListener('resize', measure);
    return () => { window.removeEventListener('resize', measure); probe.remove(); };
  }, []);
  return font;
}
