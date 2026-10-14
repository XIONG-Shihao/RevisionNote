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
export const dueAt = (section: RevisionSection, days: number) => {
  const date = new Date(section.finishedAt);
  date.setDate(date.getDate() + days);
  return date.getTime();
};
export type RevisionUrgency = 'upcoming' | 'today' | 'overdue';
export function reminderUrgency(due: number, now: number): RevisionUrgency {
  const dayStart = (time: number) => { const date = new Date(time); date.setHours(0, 0, 0, 0); return date.getTime(); };
  const date = dayStart(due), today = dayStart(now);
  return date < today ? 'overdue' : date === today ? 'today' : 'upcoming';
}
export function sectionUrgency(section: RevisionSection, now: number): RevisionUrgency {
  let earliest = Infinity;
  for (const days of section.intervals) if (!section.reviewed[String(days)]) earliest = Math.min(earliest, dueAt(section, days));
  return earliest === Infinity ? 'upcoming' : reminderUrgency(earliest, now);
}
export function revisionSummary(note: Note, now: number) {
  const result = { today: 0, overdue: 0, total: 0 };
  if (!note.deletedAt) for (const section of sectionsOf(note.content)) {
    const state = sectionUrgency(section, now);
    if (state !== 'upcoming') { result[state]++; result.total++; }
  }
  return result;
}
// Visit each node once, rather than rescanning the document for each section
// (and again for each of that section's reminder cards).
export function contentSectionIds(content: JSONContent): Set<string> {
  const ids = new Set<string>();
  const visit = (node: JSONContent): boolean => {
    let nonempty = !!node.text?.trim() || node.type === 'drawing'
      || (node.type === 'attachment' && !!(node.attrs?.name ?? 'Attachment').trim());
    for (const child of node.content ?? []) nonempty = visit(child) || nonempty;
    if (nonempty) for (const id of node.attrs?.revisionIds ?? []) ids.add(id);
    return nonempty;
  };
  visit(content);
  return ids;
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
export const displayDate = (timestamp: number) => localInput(timestamp).replace('T', ' ');

// A saved completion date belongs to the section, never to the note's last edit.
export function preserveCompletionDates(previous: JSONContent, next: JSONContent): JSONContent {
  const dates = new Map(sectionsOf(previous).map(section => [section.id, section]));
  if (!next.attrs?.revisionSections) return next;
  return { ...next, attrs: { ...next.attrs, revisionSections: sectionsOf(next).map(section => {
    const saved = dates.get(section.id);
    return saved ? { ...section, finishedAt: saved.finishedAt, createdAt: saved.createdAt } : section;
  }) } };
}
