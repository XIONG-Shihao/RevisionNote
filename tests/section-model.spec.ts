import { test, expect } from '@playwright/test';
import type { JSONContent } from '@tiptap/core';
import { contentSectionIds, sectionUrgency, type RevisionSection } from '../src/revisions/model';
import { groupNotes } from '../src/dates';
import type { Note } from '../src/types';

const hasContent = (content: JSONContent, id: string) => contentSectionIds(content).has(id);

test('section presence distinguishes removed text from nested text and non-text content', () => {
  const paragraph = (text: string, ids: string[] = ['section']): JSONContent => ({ type: 'paragraph', attrs: { revisionIds: ids }, content: [{ type: 'text', text }] });
  const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });
  expect(hasContent(doc(paragraph('')), 'section')).toBe(false);
  expect(hasContent(doc(paragraph(' \n\t')), 'section')).toBe(false);
  expect(hasContent(doc(paragraph('Unrelated content', [])), 'section')).toBe(false);
  expect(hasContent(doc({ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph('可复习的内容')] }] }] }), 'section')).toBe(true);
  expect(hasContent(doc({ type: 'attachment', attrs: { name: 'lecture.m4a', revisionIds: ['section'] } }), 'section')).toBe(true);
  expect(hasContent(doc({ type: 'drawing', attrs: { revisionIds: ['section'] } }), 'section')).toBe(true);
  expect(hasContent(doc({ type: 'drawing', attrs: { revisionIds: ['other'] } }), 'section')).toBe(false);
});

test('content indexing visits all blocks once and records every overlapping section', () => {
  let visits = 0;
  const content: JSONContent = { type:'doc', content:Array.from({ length:4000 }, (_, i) => ({
    type:'paragraph', attrs:{ revisionIds:[String(i), 'shared'] },
    get content() { visits++; return [{ type:'text',text:'学习内容' }]; },
  })) };
  const index = contentSectionIds(content);
  expect(visits).toBe(4000);
  expect(index.size).toBe(4001);
  expect(index.has('shared')).toBe(true);
  expect(index.has('3999')).toBe(true);
});

test('urgency uses the earliest unfinished review even when intervals are unsorted', () => {
  const finishedAt = new Date(2026, 9, 10, 12).getTime();
  const now = new Date(2026, 9, 13, 9).getTime();
  const section: RevisionSection = { id: 'section', name: 'Study', description: '', finishedAt, createdAt: finishedAt, intervals: [7,3,1], reviewed: {} };
  expect(sectionUrgency(section, now)).toBe('overdue');
  section.reviewed['1'] = now; expect(sectionUrgency(section, now)).toBe('today');
  section.reviewed['3'] = now; expect(sectionUrgency(section, now)).toBe('upcoming');
  section.reviewed['7'] = now; expect(sectionUrgency(section, now)).toBe('upcoming');
  expect(sectionUrgency({ ...section, intervals: [] }, now)).toBe('upcoming');
});

test('large same-day groups preserve sorting and input order; trash uses deletion dates', () => {
  const now = Date.now();
  const make = (id: number): Note => ({ id: String(id), title: String(id), text: String(id), content: { type: 'doc' }, createdAt: now, updatedAt: now - id, deletedAt: null });
  const notes = Array.from({ length: 10000 }, (_, id) => make(id)).reverse();
  const originalOrder = notes.map(note => note.id);
  const groups = groupNotes(notes);
  expect(groups.flatMap(([, notes]) => notes).map(note => note.id)).toEqual([...originalOrder].reverse());
  expect(notes.map(note => note.id)).toEqual(originalOrder);
  const trash = [{ ...make(0), deletedAt: now - 100 }, { ...make(1), deletedAt: now }];
  expect(groupNotes(trash, true).flatMap(([, notes]) => notes).map(note => note.id)).toEqual(['1','0']);
});
