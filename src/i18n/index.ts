import { useSyncExternalStore } from 'react';
import chinese from './zh-CN.json' with { type: 'json' };

export type Locale = 'zh-CN' | 'en';
export const LANGUAGE_KEY = 'revision-notes-language';
const listeners = new Set<() => void>();
const reverse = new Map(Object.entries(chinese).map(([key, value]) => [value, key]));
let locale: Locale = 'zh-CN';
try { if (localStorage.getItem(LANGUAGE_KEY) === 'en') locale = 'en'; } catch { /* Preferences are optional. */ }
export const getLocale = () => locale;
export function setLocale(next: Locale) {
  if (next === locale) return;
  locale = next;
  try { localStorage.setItem(LANGUAGE_KEY, next); } catch { /* Note storage does not depend on preferences. */ }
  document.documentElement.lang = next;
  document.title = t('Revision Notes');
  listeners.forEach(listener => listener());
}
export function useI18n() {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, getLocale, getLocale);
}
export function t(message: string, params: Record<string, string | number> = {}): string {
  const key = reverse.get(message) ?? message;
  const template = locale === 'zh-CN' ? chinese[key as keyof typeof chinese] ?? key : key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`));
}
export function countText(singular: string, plural: string, count: number) {
  return t(count === 1 ? singular : plural, { count });
}
export function errorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const clean = raw.replace(/^Error: /, '');
  if (clean.includes('\n')) return clean.split('\n').map(errorText).join('\n');
  const key = reverse.get(clean) ?? clean;
  if (key in chinese) return t(key);
  const savePrefix = "Your latest changes haven't saved.";
  if (clean.startsWith(savePrefix)) return `${t(savePrefix)} ${errorText(clean.slice(savePrefix.length).trim())}`;
  const oversized = clean.match(/^(.*?) is larger than 20 MB\.$/);
  if (oversized) return t('{name} is larger than 20 MB.', { name: oversized[1] });
  // A native import error may prefix a controlled message with an arbitrary filename.
  const entry = Object.keys(chinese).find(message => !message.includes('{') && clean.endsWith(`: ${message}`));
  if (entry) return clean.slice(0, -entry.length) + t(entry);
  return locale === 'zh-CN' ? `${t('The operation could not be completed.')} ${clean}` : clean;
}
const segmenters = new Map<Locale, Intl.Segmenter>();
export function wordCount(text: string, language: Locale = locale) {
  // Intl.Segmenter counts Chinese words as well as whitespace-delimited languages.
  let segmenter = segmenters.get(language);
  if (!segmenter) { segmenter = new Intl.Segmenter(language, { granularity: 'word' }); segmenters.set(language, segmenter); }
  let count = 0;
  for (const part of segmenter.segment(text)) if (part.isWordLike) count++;
  return count;
}
if (typeof document !== 'undefined') { document.documentElement.lang = locale; document.title = t('Revision Notes'); }
