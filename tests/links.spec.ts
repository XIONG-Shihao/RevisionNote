import { test, expect, type Page } from '@playwright/test';
const body = (page: Page) => page.getByRole('textbox', { name: 'Note body', exact: true });
const saved = (page: Page) => expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');
async function selectText(page: Page) {
  await body(page).press('ControlOrMeta+a');
  await body(page).locator('h1').click({ button: 'right' });
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('revision-notes-language', 'en'));
  await page.goto('/'); await expect(body(page)).toContainText('A little space for your thoughts');
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await expect(body(page)).toHaveText(''); await expect(body(page)).toHaveAttribute('contenteditable', 'true');
  await body(page).fill('细胞结构参考资料');
});
test('selected text links support insertion, editing, removal, undo/redo and persistence', async ({ page }) => {
  await selectText(page);
  await page.getByRole('menuitem', { name: 'Insert link', exact: true }).click();
  await page.getByRole('textbox', { name: 'Link address', exact: true }).fill('example.com/cells');
  await page.getByRole('button', { name: 'Save link', exact: true }).click();
  await expect(body(page).locator('a')).toHaveText('细胞结构参考资料');
  await expect(body(page).locator('a')).toHaveAttribute('href', 'https://example.com/cells');
  await saved(page); await page.reload();
  await expect(body(page).locator('a')).toHaveAttribute('href', 'https://example.com/cells');
  await body(page).locator('a').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit link', exact: true }).click();
  await page.getByRole('textbox', { name: 'Link address', exact: true }).fill('https://example.com/new');
  await page.getByRole('button', { name: 'Save link', exact: true }).click();
  await expect(body(page).locator('a')).toHaveAttribute('href', 'https://example.com/new');
  await body(page).press('ControlOrMeta+z'); await expect(body(page).locator('a')).toHaveAttribute('href', 'https://example.com/cells');
  await body(page).press('ControlOrMeta+y'); await expect(body(page).locator('a')).toHaveAttribute('href', 'https://example.com/new');
  await body(page).locator('a').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Remove link', exact: true })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Edit link', exact: true }).click();
  const footer = page.locator('.link-dialog footer');
  await expect(footer.locator('button')).toHaveText(['Remove link', 'Cancel', 'Save link']);
  await footer.getByRole('button', { name: 'Remove link', exact: true }).click();
  await expect(body(page).locator('a')).toHaveCount(0); await expect(body(page)).toHaveText('细胞结构参考资料');
});
test('link dialog validates protocols, cancels without edits and localizes', async ({ page }) => {
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  const chineseBody = page.getByRole('textbox', { name: '笔记正文', exact: true });
  await chineseBody.press('ControlOrMeta+a'); await chineseBody.locator('h1').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '插入链接', exact: true }).click();
  await page.getByRole('textbox', { name: '链接地址', exact: true }).fill('javascript:alert(1)');
  await page.getByRole('button', { name: '保存链接', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('请输入有效');
  await page.getByRole('dialog').press('Escape');
  await expect(chineseBody.locator('a')).toHaveCount(0);
  await expect(chineseBody).toHaveText('细胞结构参考资料');
});
test('insert at a caret adds display text and leaves following typing outside the link', async ({ page }) => {
  await body(page).press('ControlOrMeta+End');
  await body(page).press('ControlOrMeta+k');
  await page.getByRole('menuitem', { name: 'Insert link', exact: true }).click();
  await page.getByRole('textbox', { name: 'Link address', exact: true }).fill('mailto:student@example.com');
  await page.getByRole('textbox', { name: 'Text to display', exact: true }).fill('联系老师');
  await page.getByRole('button', { name: 'Save link', exact: true }).click();
  await expect(body(page).locator('a')).toHaveText('联系老师');
  await page.keyboard.type(' more');
  await expect(body(page).locator('a')).toHaveText('联系老师');
  await expect(body(page)).toContainText('联系老师 more');
  await saved(page);
});

test('link insertion extends editing operations instead of replacing them in the preview menu', async ({ page }) => {
  await selectText(page);
  for (const name of ['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Select all', 'Insert link']) await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Copy', exact: true })).toBeEnabled();
  await page.getByRole('menuitem', { name: 'Select all', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().trim())).toBe('细胞结构参考资料');
  // Keep setup typing and this new edit in separate 500 ms undo groups.
  await page.waitForTimeout(550);
  await body(page).press('ArrowRight'); await body(page).pressSequentially('新增');
  await body(page).locator('h1').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Undo', exact: true }).click();
  await expect(body(page)).toHaveText('细胞结构参考资料');
  await body(page).locator('h1').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Redo', exact: true }).click();
  await expect(body(page)).toHaveText('细胞结构参考资料新增');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => '粘贴的文字' } }));
  await body(page).press('ControlOrMeta+End'); await body(page).press('ControlOrMeta+k');
  await page.getByRole('menuitem', { name: 'Paste', exact: true }).click();
  await expect(body(page)).toContainText('粘贴的文字'); await saved(page);
});

test('native path leaves the system menu event uncancelled and handles only valid link actions', async ({ page }) => {
  await page.evaluate(() => window.__revisionNoteNativeMenu = true);
  await body(page).press('ControlOrMeta+a');
  const result = await body(page).locator('h1').evaluate(element => {
    const box = element.getBoundingClientRect();
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 });
    element.dispatchEvent(event);
    return { prevented: event.defaultPrevented, context: window.__revisionNoteLinkContext };
  });
  expect(result.prevented).toBe(false); expect(result.context?.labels.edit).toBe('Insert link');
  await expect(page.getByRole('menu', { name: 'Text actions', exact: true })).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('revision-note-link-action', { detail: { token: 'stale-context', action: 'edit' } })));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('revision-note-link-action', { detail: { token: window.__revisionNoteLinkContext!.token, action: 'edit' } })));
  await expect(page.getByRole('dialog', { name: 'Insert link', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Link address', exact: true }).fill('https://example.com/retained-menu');
  await page.getByRole('button', { name: 'Save link', exact: true }).click();
  await expect(body(page).locator('a')).toHaveAttribute('href', 'https://example.com/retained-menu');
  await body(page).evaluate(element => (element as any).editor.commands.setTextSelection({ from: 3, to: 5 }));
  await body(page).locator('a').evaluate(element => {
    const box = element.getBoundingClientRect();
    element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }));
  });
  expect(await body(page).evaluate(element => { const selection = (element as any).editor.state.selection; return { from: selection.from, to: selection.to }; })).toEqual({ from: 3, to: 5 });
  expect(await page.evaluate(() => window.__revisionNoteLinkContext!.labels)).toEqual({ edit: 'Edit link', open: 'Open link' });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('revision-note-link-action', { detail: { token: window.__revisionNoteLinkContext!.token, action: 'edit' } })));
  await page.getByRole('dialog', { name: 'Edit link', exact: true }).getByRole('button', { name: 'Remove link', exact: true }).click();
  await expect(body(page).locator('a')).toHaveCount(0);
  await expect(body(page)).toHaveText('细胞结构参考资料');
  await body(page).press('ControlOrMeta+z'); await expect(body(page).locator('a')).toHaveAttribute('href', 'https://example.com/retained-menu');
  await saved(page);
});


test('Chinese link removal lives at the left of the edit dialog footer and is absent during insertion', async ({ page }) => {
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  const note = page.getByRole('textbox', { name: '笔记正文', exact: true });
  await note.press('ControlOrMeta+a'); await note.locator('h1').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '插入链接', exact: true }).click();
  await expect(page.getByRole('button', { name: '移除链接', exact: true })).toHaveCount(0);
  await page.getByRole('textbox', { name: '链接地址', exact: true }).fill('https://example.com/zh');
  await page.getByRole('button', { name: '保存链接', exact: true }).click();
  await note.locator('a').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: '移除链接', exact: true })).toHaveCount(0);
  await page.getByRole('menuitem', { name: '编辑链接', exact: true }).click();
  await expect(page.locator('.link-dialog footer button')).toHaveText(['移除链接', '取消', '保存链接']);
  const boxes = await page.locator('.link-dialog footer button').evaluateAll(elements => elements.map(element => { const box = element.getBoundingClientRect(); return { left: box.left, top: box.top }; }));
  expect(boxes[0].left).toBeLessThan(boxes[1].left); expect(boxes[0].top).toBe(boxes[1].top); expect(boxes[0].top).toBe(boxes[2].top);
  await page.getByRole('button', { name: '移除链接', exact: true }).click(); await expect(note.locator('a')).toHaveCount(0);
  await expect(note).toHaveText('细胞结构参考资料'); await saved(page);
  await note.press('ControlOrMeta+z'); await expect(note.locator('a')).toHaveAttribute('href', 'https://example.com/zh');
});
