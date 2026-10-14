import { fillCompletion } from './helpers/completion';
import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { Note } from '../src/types';
import { DAY, localInput, sectionsOf } from '../src/revisions/model';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('revision-notes-language', 'en')); });

const body = (page: Page) => page.getByRole('textbox', { name: 'Note body', exact: true });
const saved = (page: Page) => expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');
async function newNote(page: Page, title = 'Learning journal') {
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await expect(page.locator('.note-card.selected strong')).toHaveText('New Note');
  await expect(body(page)).toHaveAttribute('contenteditable', 'true');
  await body(page).fill(title); await body(page).press('End');
  for (const paragraph of ['Memory improves through retrieval.', 'Spacing practice helps ideas stick.', 'New material belongs to a later section.']) {
    await body(page).press('Enter'); await page.keyboard.insertText(paragraph);
  }
  await page.getByRole('button', { name: 'Revision sections', exact: true }).click();
}
async function select(page: Page, first = 0, last = first) {
  await body(page).evaluate((element, indices) => {
    const paragraphs = element.querySelectorAll('p');
    const range = document.createRange();
    range.setStart(paragraphs[indices[0]], 0);
    range.setEnd(paragraphs[indices[1]], paragraphs[indices[1]].childNodes.length);
    element.focus(); const selection = window.getSelection()!;
    selection.removeAllRanges(); selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  }, [first, last]);
  await expect(page.getByRole('button', { name: /Create section/ }).first()).toBeEnabled();
}
async function caret(page: Page, paragraph: number, offset: number | 'end') {
  const target = body(page).locator('p').nth(paragraph);
  await target.evaluate((element, offset) => {
    const root = element.closest('[contenteditable]') as HTMLElement & { editor: import('@tiptap/core').Editor };
    const position = root.editor.view.posAtDOM(element, 0) + (offset === 'end' ? element.textContent!.length : offset);
    root.editor.commands.setTextSelection(position); root.editor.view.focus();
  }, offset);
  await expect.poll(() => target.evaluate(element => {
    const root = element.closest('[contenteditable]') as HTMLElement & { editor: import('@tiptap/core').Editor };
    return root.editor.state.selection.$from.parentOffset;
  })).toBe(offset === 'end' ? (await target.textContent())!.length : offset);
}
async function create(page: Page, name: string, completed: number, days = '3, 7') {
  await page.getByRole('button', { name: /Create section/ }).first().click();
  await page.getByRole('textbox', { name: 'Section name', exact: true }).fill(name);
  await page.getByRole('textbox', { name: 'Section description' }).fill('Return to the ideas, then test what you remember.');
  await fillCompletion(page, localInput(completed));
  await page.getByRole('textbox', { name: 'Reminder intervals' }).fill(days);
  await page.getByRole('button', { name: 'Create section', exact: true }).click();
  await expect(page.getByRole('article', { name: `Section: ${name}` })).toBeVisible();
  await saved(page);
}
async function stored(page: Page, title = 'Learning journal'): Promise<Note> {
  await saved(page);
  return page.evaluate(title => new Promise<Note>((resolve, reject) => {
    const open = indexedDB.open('revision-notes');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction('notes').objectStore('notes').getAll();
      request.onsuccess = () => { resolve(request.result.find((note: Note) => note.title === title)); open.result.close(); };
    };
  }), title);
}

test.beforeEach(async ({ page }) => { await page.goto('/'); await expect(body(page)).toContainText('A little space for your thoughts'); });

test('independent sections keep first completion dates through editing, formatting and reopening', async ({ page }, testInfo) => {
  await newNote(page); await select(page, 0, 1);
  const firstDate = Date.now() - DAY * 4;
  await create(page, 'Retrieval & spacing', firstDate);
  const first = sectionsOf((await stored(page)).content)[0];
  await select(page, 2); await create(page, 'Next chapter', Date.now() - DAY);
  await expect(page.locator('.revision-card')).toHaveCount(2);
  let note = await stored(page);
  expect(note.content.content![1].attrs!.revisionIds).toEqual([first.id]);
  expect(note.content.content![2].attrs!.revisionIds).toEqual([first.id]);
  expect(note.content.content![3].attrs!.revisionIds).not.toContain(first.id);
  await body(page).locator('p').first().fill('Memory improves through retrieval, including later edits.');
  await page.getByRole('button', { name: 'Text style', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Heading', exact: true }).click();
  await saved(page); note = await stored(page);
  expect(sectionsOf(note.content)[0]).toEqual(first);
  expect(note.content.content![1].attrs!.revisionIds).toEqual([first.id]);
  await page.reload(); await page.getByRole('button', { name: 'Revision sections', exact: true }).click();
  await page.getByRole('button', { name: 'Retrieval & spacing', exact: true }).click();
  await expect(page.locator('.revision-linked')).toHaveCount(2);
  await expect(page.getByRole('checkbox', { name: 'Review Retrieval & spacing after 3 days' })).not.toBeChecked();
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: `artifacts/revision-sections-${testInfo.project.name}.png`, animations: 'disabled' });
});

test('new paragraphs at a section edge start without its reminder date; splitting inside keeps the section', async ({ page }) => {
  await newNote(page); await select(page, 0); await create(page, 'First day', Date.now() - DAY);
  const id = sectionsOf((await stored(page)).content)[0].id;
  await caret(page, 0, 2); await page.keyboard.press('Enter');
  let note = await stored(page);
  expect(note.content.content![1].attrs!.revisionIds).toEqual([id]);
  expect(note.content.content![2].attrs!.revisionIds).toEqual([id]);
  await caret(page, 1, 'end'); await page.keyboard.press('Enter'); await page.keyboard.insertText('New paragraphs need their own completion date.');
  note = await stored(page);
  expect(note.content.content![3].attrs!.revisionIds).toEqual([]);
  expect(sectionsOf(note.content)).toHaveLength(1);
});

test('deleted content retains section, dates, reminders and an explicit removal state', async ({ page }) => {
  await newNote(page); await select(page, 0, 2); await create(page, 'Retained section', Date.now() - 8 * DAY);
  const section = sectionsOf((await stored(page)).content)[0];
  await body(page).click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Backspace');
  await expect(page.getByText('Content removed', { exact: true })).toBeVisible(); await saved(page);
  await page.reload(); await page.getByRole('button', { name: 'Revision sections', exact: true }).click();
  expect(sectionsOf((await stored(page, 'New Note')).content)[0]).toEqual(section);
  await page.getByRole('button', { name: 'Retained section', exact: true }).click();
  await expect(page.getByText('Content removed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete section: Retained section', exact: true }).click();
  await expect(page.getByText('No sections yet', { exact: true })).toBeVisible();
  await expect(body(page)).toHaveText('');
});

test('a due review completes independently; the next date stays anchored and review survives reload', async ({ page }) => {
  await newNote(page); await select(page, 0, 1); await create(page, 'Spaced review', Date.now() - 4 * DAY);
  const before = await stored(page), section = sectionsOf(before.content)[0];
  await page.getByRole('button', { name: /Revision reminders/ }).click();
  await expect(page.locator('.reminder-card')).toHaveCount(1);
  await expect(page.locator('.reminder-card')).toContainText('3-day review · Overdue');
  await page.getByRole('button', { name: 'Mark reviewed', exact: true }).click();
  await expect(page.getByText('No overdue reviews', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'All scheduled', exact: true }).click();
  await expect(page.locator('.reminder-card')).toHaveCount(1);
  await expect(page.locator('.reminder-card')).toContainText('7-day review · Upcoming');
  const after = await stored(page);
  expect(after.updatedAt).toBe(before.updatedAt);
  expect(sectionsOf(after.content)[0].finishedAt).toBe(section.finishedAt);
  expect(sectionsOf(after.content)[0].reviewed['3']).toBeGreaterThan(section.finishedAt);
  await page.reload(); await page.getByRole('button', { name: 'Revision sections', exact: true }).click();
  await page.getByRole('button', { name: 'Spaced review', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Review Spaced review after 3 days' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Review Spaced review after 7 days' })).not.toBeChecked();
});

test('global reminders update other notes and pause in trash without losing schedules', async ({ page }) => {
  await newNote(page); await select(page, 0); await create(page, 'Earlier section', Date.now() - 8 * DAY);
  await page.getByRole('button', { name: 'Close revision panel' }).click();
  await newNote(page, 'Another journal'); await select(page, 1); await create(page, 'Later section', Date.now() - DAY);
  await page.getByRole('button', { name: /Revision reminders/ }).click();
  await expect(page.locator('.reminder-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Mark reviewed' }).first().click(); await saved(page);
  expect(sectionsOf((await stored(page)).content)[0].reviewed['3']).toBeTruthy();
  await page.locator('.reminder-open').click();
  await expect(body(page)).toContainText('Learning journal');
  await expect(page.locator('.revision-linked')).toHaveCount(1);
  await page.locator('.note-card.selected').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Delete note', exact: true }).click();
  await page.getByRole('button', { name: /Revision reminders/ }).click();
  await expect(page.getByText('No overdue reviews', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Recently Deleted/ }).click();
  await page.locator('.note-card.selected').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Restore note', exact: true }).click();
  await page.getByRole('button', { name: /Revision reminders/ }).click();
  await expect(page.locator('.reminder-card')).toHaveCount(1);
});

test('editing a schedule cannot change first completion; invalid days are rejected', async ({ page }) => {
  await newNote(page); await select(page, 0);
  await page.getByRole('button', { name: /Create section/ }).click();
  await page.getByRole('textbox', { name: 'Section name', exact: true }).fill('Schedule');
  await page.getByRole('textbox', { name: 'Reminder intervals' }).fill('0, -2');
  await page.getByRole('button', { name: 'Create section', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Enter days from 1 to 3650');
  await page.getByRole('textbox', { name: 'Reminder intervals' }).fill('3, 7, 3');
  await page.getByRole('button', { name: 'Create section', exact: true }).click(); await saved(page);
  const original = sectionsOf((await stored(page)).content)[0];
  expect(original.intervals).toEqual([3, 7]);
  await page.getByRole('button', { name: 'Edit section: Schedule' }).click();
  await expect(page.getByLabel('First completed', { exact: true })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Section name', exact: true }).fill('Renamed section');
  await page.getByRole('textbox', { name: 'Reminder intervals' }).fill('1, 3, 7, 14');
  await page.getByRole('button', { name: 'Save section', exact: true }).click(); await saved(page);
  const renamed = sectionsOf((await stored(page)).content)[0];
  expect(renamed.finishedAt).toBe(original.finishedAt);
  expect(renamed.intervals).toEqual([1, 3, 7, 14]);
  await body(page).click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.insertText('Replacement content keeps the section date.');
  await saved(page);
  expect(sectionsOf((await stored(page, 'Replacement content keeps the section date.')).content)[0].finishedAt).toBe(original.finishedAt);
});

test('joining paragraphs preserves both sections and undo keeps their original completion dates', async ({ page }) => {
  await newNote(page); await select(page, 0); await create(page, 'Section one', Date.now() - DAY * 4);
  await select(page, 1); await create(page, 'Section two', Date.now() - DAY);
  const original = sectionsOf((await stored(page)).content);
  await caret(page, 1, 0); await page.keyboard.press('Backspace');
  let note = await stored(page);
  expect(note.content.content![1].attrs!.revisionIds.sort()).toEqual(original.map(section => section.id).sort());
  expect(sectionsOf(note.content)).toEqual(original);
  await page.keyboard.press('ControlOrMeta+z'); note = await stored(page);
  expect(sectionsOf(note.content)).toEqual(original);
  expect(note.content.content![1].attrs!.revisionIds).toContain(original[0].id);
  expect(note.content.content![2].attrs!.revisionIds).toContain(original[1].id);
});

test('new sections use the five default intervals and accept mixed comma, Chinese comma and space separators', async ({ page }) => {
  await newNote(page); await select(page, 0);
  await page.getByRole('button', { name: /^Create section/ }).click();
  await expect(page.getByRole('textbox', { name: 'Reminder intervals' })).toHaveValue('1, 3, 7, 15, 30');
  await page.getByRole('textbox', { name: 'Section name', exact: true }).fill('Default schedule');
  await page.getByRole('button', { name: 'Create section', exact: true }).click();
  await saved(page);
  expect(sectionsOf((await stored(page)).content)[0].intervals).toEqual([1, 3, 7, 15, 30]);
  await select(page, 1);
  await create(page, 'Mixed separators', Date.now() - DAY, '３０，１ ３,７ １５，３');
  expect(sectionsOf((await stored(page)).content)[1].intervals).toEqual([1, 3, 7, 15, 30]);
  await page.getByRole('button', { name: 'Edit section: Mixed separators', exact: true }).click();
  for (const invalid of ['1,,3', '1 3.5', '1 -3', '1 3651']) {
    await page.getByRole('textbox', { name: 'Reminder intervals' }).fill(invalid);
    await page.getByRole('button', { name: 'Save section', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Enter days from 1 to 3650');
    expect(sectionsOf((await stored(page)).content)[1].intervals).toEqual([1, 3, 7, 15, 30]);
  }
});

test('completion controls keep YYYY-MM-DD and localize AM/PM; invalid dates cannot create a section', async ({ page }) => {
  await newNote(page); await select(page, 0);
  await page.getByRole('button', { name: /^Create section/ }).click();
  await page.getByRole('textbox', { name: 'Section name', exact: true }).fill('Dated section');
  await expect(page.getByLabel('First completed', { exact: true })).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await fillCompletion(page, '2026-02-31T12:45');
  await page.getByRole('button', { name: 'Create section', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Choose a first completion date');
  await expect(page.locator('.revision-card')).toHaveCount(0);
  await fillCompletion(page, '2026-01-01T00:05');
  await expect(page.getByLabel('Completion hour', { exact: true })).toHaveValue('12');
  await expect(page.getByLabel('Completion period', { exact: true })).toHaveValue('AM');
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await expect(page.getByLabel('首次完成时间', { exact: true })).toHaveValue('2026-01-01');
  await expect(page.getByLabel('完成时间：上午/下午', { exact: true })).toContainText('上午下午');
  await expect(page.getByLabel('完成时间：上午/下午', { exact: true })).toHaveValue('AM');
  await page.getByRole('button', { name: '创建分节', exact: true }).click(); await saved(page);
  const before = await stored(page);
  await expect(page.locator('.section-completed')).toHaveText('首次完成于 2026-01-01 上午 12:05');
  await expect(page.locator('.review-row time').first()).toHaveText('2026-01-02 上午 12:05');
  await page.getByRole('button', { name: '语言', exact: true }).click();
  await expect(page.locator('.section-completed')).toHaveText('First completed 2026-01-01 12:05 AM');
  expect(await stored(page)).toEqual(before);
  await select(page, 1); await create(page, 'Noon section', new Date('2026-01-01T12:00').getTime());
  await expect(page.getByRole('article', { name: 'Section: Noon section', exact: true }).locator('.section-completed')).toHaveText('First completed 2026-01-01 12:00 PM');
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await expect(page.getByRole('article', { name: '分节：Noon section', exact: true }).locator('.section-completed')).toHaveText('首次完成于 2026-01-01 下午 12:00');
});
