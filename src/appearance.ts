import { useLayoutEffect, useState, useSyncExternalStore } from 'react';

export const paperThemes = [
  { id: 'default', name: 'Default', paper: '#fffefa', accent: '#b78a25' },
  { id: 'white', name: 'White paper', paper: '#ffffff', accent: '#656970' },
  { id: 'warm', name: 'Warm paper', paper: '#fff3cf', accent: '#997020' },
  { id: 'green', name: 'Green', paper: '#f0f6ee', accent: '#47774e' },
  { id: 'blue', name: 'Blue', paper: '#eff5fc', accent: '#427aa6' },
  { id: 'gray', name: 'Gray', paper: '#363636', accent: '#626262' },
  { id: 'lavender', name: 'Lavender', paper: '#f6f0fa', accent: '#836299' },
] as const;
export type PaperTheme = typeof paperThemes[number]['id'];
function readPreference(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
export function useAppearance() {
  const [theme, setTheme] = useState<PaperTheme>(() => paperThemes.find(item => item.id === readPreference('revision-notes-theme'))?.id ?? 'default');
  const [dark, setDark] = useState(() => readPreference('revision-notes-dark') === 'true');
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.mode = dark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = dark || theme === 'gray' ? 'dark' : 'light';
    window.dispatchEvent(new Event('note-appearance-changed'));
    try { localStorage.setItem('revision-notes-theme', theme); localStorage.setItem('revision-notes-dark', String(dark)); } catch { /* Preferences do not prevent editing. */ }
  }, [theme, dark]);
  return { theme, setTheme, dark, setDark };
}

// Repaint ink previews without editing the stored colors or PNG exports.
export function useDarkPaper() {
  return useSyncExternalStore(callback => {
    window.addEventListener('note-appearance-changed', callback);
    return () => window.removeEventListener('note-appearance-changed', callback);
  }, () => document.documentElement.dataset.mode === 'dark' || document.documentElement.dataset.theme === 'gray');
}
export function displayInkColor(color: string, darkPaper: boolean) {
  if (!darkPaper || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  const channels = [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
  return Math.max(...channels) - Math.min(...channels) < 24 && Math.max(...channels) < 100 ? '#ededeb' : color;
}
