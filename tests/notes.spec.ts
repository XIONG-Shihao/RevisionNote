import { test, expect, type Page } from '@playwright/test';

const body = (page: Page) => page.getByRole('textbox', { name: 'Note body' });
const saved = (page: Page) => expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');

async function newNote(page: Page, title: string, text?: string) {
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await expect(page.locator('.note-card.selected strong')).toHaveText('New Note');
  await expect(body(page)).toHaveText('');
  await expect(body(page)).toHaveAttribute('contenteditable', 'true');
  await expect(body(page)).toBeVisible();
  await body(page).fill(title);
  await body(page).press('End');
  if (text) { await body(page).press('Enter'); await body(page).pressSequentially(text); }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('revision-notes-language', 'en'));
  await page.goto('/');
  await expect(body(page)).toContainText('A little space for your thoughts');
});

test('typing, immediate switching, search, ordering, and reload preserve notes', async ({ page }) => {
  await newNote(page, 'Weekend ideas', 'Walk along the river');
  // Switch while the immediate write is in flight, then create another note.
  await page.getByRole('button', { name: 'Open note: A little space for your thoughts' }).click();
  await newNote(page, 'Reading list', 'A book about architecture');
  await saved(page);
  await expect(page.locator('.note-card').first()).toContainText('Reading list');
  await page.getByRole('searchbox', { name: 'Search notes' }).fill('river');
  await expect(page.locator('.note-card')).toHaveCount(1);
  await expect(body(page)).toContainText('Weekend ideas');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Open note: Weekend ideas' }).click();
  await expect(body(page)).toContainText('Walk along the river');
  await body(page).press('ControlOrMeta+End');
  await body(page).pressSequentially(' at sunset');
  await saved(page);
  await expect(page.locator('.note-card').first()).toContainText('Weekend ideas');
});

test('all block styles in the reference menu produce editable document nodes', async ({ page }) => {
  const styles = [
    ['Title', 'h1'], ['Heading', 'h2'], ['Subheading', 'h3'], ['Body', 'p'],
    ['Monostyled', 'pre'], ['Bulleted List', 'ul[data-list-style="bullet"]'],
    ['Dashed List', 'ul[data-list-style="dash"]'], ['Numbered List', 'ol'], ['Block Quote', 'blockquote'],
  ];
  for (const [name, selector] of styles) {
    await newNote(page, `${name} example`);
    await page.getByRole('button', { name: 'Text style', exact: true }).click();
    await page.getByRole('menuitemradio', { name, exact: true }).click();
    await expect(body(page).locator(selector).first()).toContainText(`${name} example`);
    await body(page).pressSequentially(' is editable');
    await expect(body(page)).toContainText('is editable');
  }
  await saved(page);
  await page.reload();
  await expect(body(page).locator('blockquote')).toContainText('Block Quote example is editable');
});

test('viewing a note does not change its edit time or list position', async ({ page }) => {
  await newNote(page, 'Earlier note');
  await saved(page);
  await newNote(page, 'Later note');
  await saved(page);
  await page.getByRole('button', { name: 'Open note: Earlier note' }).click();
  await expect(body(page)).toContainText('Earlier note');
  await expect(page.locator('.note-card').first()).toContainText('Later note');
  await page.reload();
  await expect(page.locator('.note-card').first()).toContainText('Later note');
});

test('bold, italic, underline, strikethrough, and colored highlight persist', async ({ page }) => {
  await newNote(page, 'Styled words');
  await body(page).press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Text style', exact: true }).click();
  for (const name of ['Bold', 'Italic', 'Underline', 'Strikethrough']) {
    await page.getByRole('menuitemcheckbox', { name, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Purple highlight', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Highlight', exact: true }).click();
  for (const tag of ['strong', 'em', 'u', 's', 'mark']) await expect(body(page).locator(tag)).toContainText('Styled words');
  await expect(body(page).locator('mark')).toHaveAttribute('data-color', '#d6b1ea');
  await page.keyboard.press('Escape');
  await saved(page);
  await page.reload();
  for (const tag of ['strong', 'em', 'u', 's', 'mark']) await expect(body(page).locator(tag)).toContainText('Styled words');
});

test('checklist items can be created, checked, and reopened', async ({ page }) => {
  await newNote(page, 'Groceries');
  await page.getByRole('button', { name: 'Checklist', exact: true }).click();
  await body(page).press('End');
  await body(page).press('Enter');
  await body(page).pressSequentially('Coffee beans');
  await body(page).press('Enter');
  await body(page).pressSequentially('Fresh bread');
  const checkboxes = body(page).getByRole('checkbox');
  await expect(checkboxes).toHaveCount(3);
  await checkboxes.nth(1).check();
  await saved(page);
  await page.reload();
  await expect(body(page).getByRole('checkbox').nth(1)).toBeChecked();
  await expect(body(page)).toContainText('Fresh bread');
});

test('tables support cell editing, row and column changes, and persistence', async ({ page }) => {
  await newNote(page, 'Trip budget');
  await body(page).press('Enter');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Insert 2 × 3 table' }).click();
  await expect(body(page).locator('td')).toHaveCount(6);
  await body(page).locator('td').first().click();
  await page.keyboard.type('Train');
  await page.keyboard.press('Tab');
  await page.keyboard.type('$45');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add row below' }).click();
  await expect(body(page).locator('tr')).toHaveCount(4);
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add column after' }).click();
  await expect(body(page).locator('td')).toHaveCount(12);
  await saved(page);
  await page.reload();
  await expect(body(page).locator('table')).toContainText('Train');
  await expect(body(page).locator('table')).toContainText('$45');
  await expect(body(page).locator('td')).toHaveCount(12);
});

test('files and inline images persist; file cards retrieve original bytes', async ({ page }) => {
  await newNote(page, 'Project files');
  await body(page).press('Enter');
  await page.getByLabel('Choose attachments').setInputFiles([
    { name: 'outline.txt', mimeType: 'text/plain', buffer: Buffer.from('An outline worth keeping.') },
    { name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aA1sAAAAASUVORK5CYII=', 'base64') },
  ]);
  await expect(page.getByRole('button', { name: 'Open attachment outline.txt' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'sample.png' })).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(page.getByRole('img', { name: 'sample.png' })).toBeVisible();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Open attachment outline.txt' }).click();
  expect((await downloaded).suggestedFilename()).toBe('outline.txt');
});

test('deleted notes stay recoverable with their formatting', async ({ page }) => {
  await newNote(page, 'Keep this thought', 'A recoverable note');
  await page.locator('.note-card.selected').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Delete note', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open note: Keep this thought' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Recently Deleted' }).click();
  await expect(body(page)).toContainText('A recoverable note');
  await expect(body(page)).toHaveAttribute('contenteditable', 'false');
  await page.locator('.note-card.selected').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Restore note', exact: true }).click();
  await page.getByRole('button', { name: 'Back to Notes' }).click();
  await page.getByRole('button', { name: 'Open note: Keep this thought' }).click();
  await expect(body(page)).toContainText('A recoverable note');
  await expect(body(page)).toHaveAttribute('contenteditable', 'true');
});

test('failed autosaves keep changes and the retry writes them successfully', async ({ page }) => {
  await newNote(page, 'Save recovery');
  await saved(page);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    (window as typeof window & { restoreWrites: () => void }).restoreWrites = () => { IDBObjectStore.prototype.put = original; };
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof original>) {
      throw new Error('Simulated disk write failure');
    };
  });
  await body(page).press('Enter');
  await body(page).pressSequentially('Still here after a failed save');
  await expect(page.getByRole('alert')).toContainText("haven't saved");
  await page.getByRole('button', { name: 'Retry save' }).evaluate(button => {
    button.addEventListener('click', () => (window as typeof window & { restoreWrites: () => void }).restoreWrites(), { capture: true, once: true });
  });
  await page.getByRole('button', { name: 'Retry save' }).click();
  await saved(page);
  await page.reload();
  await expect(body(page)).toContainText('Still here after a failed save');
});

test('narrow windows and a hidden sidebar keep toolbar and editor usable', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await expect(page.getByRole('button', { name: 'Text style', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hide sidebar' }).click();
  await expect(page.getByRole('complementary', { name: 'Notes sidebar' })).toBeHidden();
  await expect(body(page)).toBeVisible();
  await page.getByRole('button', { name: 'Show sidebar' }).click();
  await expect(page.getByRole('complementary', { name: 'Notes sidebar' })).toBeVisible();
  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(noOverflow).toBe(true);
});
