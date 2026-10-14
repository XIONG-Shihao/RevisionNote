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
  await page.getByRole('menuitem', { name: 'Remove link', exact: true }).click();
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
