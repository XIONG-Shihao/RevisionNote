import { t, getLocale } from './i18n';
import type { Note } from './types';

export function dateGroup(timestamp: number, now = new Date()): string {
  const date = new Date(timestamp);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (days <= 0) return t("Today");
  if (days === 1) return t("Yesterday");
  if (days < 7) return t("Previous 7 Days");
  if (days < 30) return t("Previous 30 Days");
  return date.toLocaleDateString(getLocale(), { month: 'long', ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

export function groupNotes(notes: Note[], trash = false) {
  const groups = new Map<string, Note[]>();
  const time = (note: Note) => trash ? note.deletedAt ?? note.updatedAt : note.updatedAt;
  [...notes].sort((a, b) => time(b) - time(a)).forEach(note => {
    const label = dateGroup(time(note));
    const group = groups.get(label);
    if (group) group.push(note);
    else groups.set(label, [note]);
  });
  return [...groups.entries()];
}

export function shortDate(timestamp: number) {
  const date = new Date(timestamp);
  return dateGroup(timestamp) === t("Today")
    ? date.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : date.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' });
}

export function notePreview(note: Note) {
  return note.text.split('\n').map(line => line.trim()).filter(Boolean).slice(1).join(' ') || t("No additional text");
}
