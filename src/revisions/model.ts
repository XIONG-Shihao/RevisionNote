import { t, getLocale } from '../i18n';
import type { JSONContent } from '@tiptap/react';
import type { Note } from '../types';

export interface RevisionSection {
  id: string;
  name: string;
  description: string;
  finishedAt: number;
  createdAt: number;
  intervals: number[];
  reviewed: Record<string, number>;
}
export const DAY = 86_400_000;
export const DEFAULT_INTERVALS = [1, 3, 7, 15, 30];
export const sectionTypes = ['paragraph', 'heading', 'codeBlock', 'attachment', 'drawing'];
export const sectionsOf = (content: JSONContent): RevisionSection[] => content.attrs?.revisionSections ?? [];
export const dueAt = (section: RevisionSection, days: number) => section.finishedAt + days * DAY;
export type RevisionUrgency = 'upcoming' | 'today' | 'overdue';
export function reminderUrgency(due: number, now: number): RevisionUrgency {
  const dayStart = (time: number) => { const date = new Date(time); date.setHours(0, 0, 0, 0); return date.getTime(); };
  const date = dayStart(due), today = dayStart(now);
  return date < today ? 'overdue' : date === today ? 'today' : 'upcoming';
}
export function sectionUrgency(section: RevisionSection, now: number): RevisionUrgency {
  const pending = section.intervals.filter(days => !section.reviewed[String(days)]);
  return pending.length ? reminderUrgency(Math.min(...pending.map(days => dueAt(section, days))), now) : 'upcoming';
}
export function revisionSummary(note: Note, now: number) {
  const result = { today: 0, overdue: 0, total: 0 };
  if (!note.deletedAt) for (const section of sectionsOf(note.content)) {
    const state = sectionUrgency(section, now);
    if (state !== 'upcoming') { result[state]++; result.total++; }
  }
  return result;
}
export function linkedContent(content: JSONContent, id: string): string[] {
  const found: string[] = [];
  const visit = (node: JSONContent) => {
    if (node.attrs?.revisionIds?.includes(id)) {
      const plain = (part: JSONContent): string => part.text ?? (part.type === 'attachment' ? part.attrs?.name ?? t("Attachment") : part.type === 'drawing' ? t("Drawing") : (part.content ?? []).map(plain).join(''));
      const text = plain(node).trim();
      if (text) found.push(text);
    }
    node.content?.forEach(visit);
  };
  visit(content);
  return found;
}
export function reminders(notes: Note[]) {
  return notes.filter(note => !note.deletedAt).flatMap(note => sectionsOf(note.content).flatMap(section =>
    section.intervals.filter(days => !section.reviewed[String(days)]).map(days => ({ note, section, days, due: dueAt(section, days) })),
  )).sort((a, b) => a.due - b.due);
}
export function parseIntervals(value: string): number[] | null {
  value = value.normalize('NFKC').replace(/，/g, ',');
  if (!/^\s*\d+(?:(?:\s*,\s*|\s+)\d+)*\s*$/.test(value)) return null;
  const values = [...new Set(value.trim().split(/[,\s]+/).map(Number))].sort((a, b) => a - b);
  return values.every(days => Number.isInteger(days) && days >= 1 && days <= 3650) ? values : null;
}
export const localInput = (timestamp: number) => {
  const date = new Date(timestamp);
  return new Date(timestamp - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const displayDate = (timestamp: number) => {
  const date = new Date(timestamp);
  const day = localInput(timestamp).slice(0, 10);
  const time = `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
  const period = t(date.getHours() < 12 ? 'AM' : 'PM');
  return getLocale() === 'zh-CN' ? `${day} ${period} ${time}` : `${day} ${time} ${period}`;
};

// A saved completion date belongs to the section, never to the note's last edit.
export function preserveCompletionDates(previous: JSONContent, next: JSONContent): JSONContent {
  const dates = new Map(sectionsOf(previous).map(section => [section.id, section]));
  if (!next.attrs?.revisionSections) return next;
  return { ...next, attrs: { ...next.attrs, revisionSections: sectionsOf(next).map(section => {
    const saved = dates.get(section.id);
    return saved ? { ...section, finishedAt: saved.finishedAt, createdAt: saved.createdAt } : section;
  }) } };
}
