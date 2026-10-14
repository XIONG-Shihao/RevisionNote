import { fillCompletion } from './helpers/completion';
import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { Note } from '../src/types';
import { localInput, DAY } from '../src/revisions/model';

const body = (page: Page) => page.getByRole('textbox', { name: '笔记正文', exact: true });
const saved = (page: Page) => expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');
async function newNote(page: Page, title = '学习笔记') {
  await page.getByRole('button', { name: '新建笔记', exact: true }).click();
  await expect(page.locator('.note-card.selected strong')).toHaveText('新笔记');
  await expect(body(page)).toHaveAttribute('contenteditable', 'true');
  await body(page).fill(title); await body(page).press('End'); await body(page).press('Enter');
  await page.keyboard.insertText('通过主动回忆和间隔复习，让知识记得更牢。');
}
async function stored(page: Page, title = '学习笔记'): Promise<Note> {
  return page.evaluate(title => new Promise<Note>((resolve, reject) => {
    const open = indexedDB.open('revision-notes'); open.onerror = () => reject(open.error);
    open.onsuccess = () => { const request = open.result.transaction('notes').objectStore('notes').getAll(); request.onsuccess = () => { resolve(request.result.find((note: Note) => note.title === title)); open.result.close(); }; };
  }), title);
}
async function noEnglishUI(page: Page, userText: string[] = []) {
  const leaks = await page.evaluate(userText => {
    const texts: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode, parent = node.parentElement;
      if (!parent || parent.closest('script,style,.tiptap') || !(parent as HTMLElement).offsetHeight) continue;
      if (node.textContent?.trim()) texts.push(node.textContent.trim());
    }
    for (const element of document.querySelectorAll('[aria-label],[title],[placeholder],[data-placeholder]')) {
      for (const attribute of ['aria-label','title','placeholder','data-placeholder']) { const value = element.getAttribute(attribute); if (value) texts.push(value); }
    }
    const allowed = ['EN','English','YYYY-MM-DD','RGB','PNG','PDF','DOCX','Markdown','Tab','Shift','Delete','Backspace','Ctrl','Aa','Helvetica','Arial','Georgia','Times New Roman','Courier New','Verdana','KB','MB',...userText];
    return texts.filter(text => {
      for (const value of allowed) text = text.split(value).join('');
      text = text.replace(/#[\da-f]{6}/gi,'');
      return /[a-z]{2,}/i.test(text);
    });
  }, userText);
  expect(leaks).toEqual([]);
}
test.beforeEach(async ({ page }) => { await page.goto('/'); await expect(body(page)).toContainText('留一处空间，安放你的想法'); });

test('Chinese defaults, dates, placeholders and saved language choice; switching never changes note content', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page).toHaveTitle('复习笔记');
  await expect(page.locator('.note-date')).toContainText('年');
  await noEnglishUI(page);
  await saved(page);
  const welcome = await stored(page, '留一处空间，安放你的想法');
  await page.getByRole('button', { name: '语言', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Task item checkbox for 找一处安静的地方书写', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: '核对项：找一处安静的地方书写', exact: true })).toBeChecked();
  expect(await stored(page, welcome.title)).toEqual(welcome);
  await noEnglishUI(page);
  await newNote(page, '用户内容 Original English text'); await saved(page);
  const original = await stored(page, '用户内容 Original English text');
  await expect(page.locator('.note-word-count')).toContainText(/\d+ 字词/);
  await page.getByRole('button', { name: '语言', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Note body' })).toContainText('用户内容 Original English text');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await stored(page, original.title)).toEqual(original);
  await page.reload(); await expect(page.getByRole('button', { name: 'New note', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await expect(body(page)).toContainText('Original English text');
  expect(await stored(page, original.title)).toEqual(original);
  await page.getByRole('button', { name: '新建笔记', exact: true }).click();
  await expect(body(page).locator('h1')).toHaveAttribute('data-placeholder', '标题');
  await page.getByRole('button', { name: '语言', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Note body' }).locator('h1')).toHaveAttribute('data-placeholder', 'Title');
});

test('all formatting, table actions, search and trash screens are localized', async ({ page }, testInfo) => {
  await newNote(page);
  await page.getByRole('button', { name: '文字样式' }).click();
  for (const name of ['粗体','斜体','下划线','删除线','高亮']) await expect(page.getByRole('menuitemcheckbox', { name, exact: true })).toBeVisible();
  for (const name of ['标题','大标题','小标题','正文','等宽文本','项目符号列表','短划线列表','编号列表','引用']) await expect(page.getByRole('menuitemradio', { name, exact: true })).toBeVisible();
  for (const name of ['黄色','绿色','蓝色','紫色','粉色']) await expect(page.getByRole('button', { name: `${name}高亮`, exact: true })).toBeVisible();
  await noEnglishUI(page);
  await mkdir('artifacts', { recursive: true }); await page.screenshot({ path: `artifacts/chinese-formatting-${testInfo.project.name}.png` });
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: '表格', exact: true }).click();
  await noEnglishUI(page); await page.getByRole('menuitem', { name: '插入 2 × 3 表格' }).click();
  await body(page).locator('td').first().click(); await page.getByRole('button', { name: '表格', exact: true }).click();
  for (const name of ['在下方添加行','在右侧添加列','删除行','删除列','切换标题行','删除表格']) await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
  await noEnglishUI(page); await page.keyboard.press('Escape');
  await page.getByRole('searchbox', { name: '搜索笔记' }).fill('不存在的关键词');
  await expect(page.getByText('没有匹配的笔记')).toBeVisible(); await noEnglishUI(page);
  await page.getByRole('button', { name: '清除搜索' }).click();
  await page.locator('.note-card.selected').click({ button: 'right' }); await page.getByRole('menuitem', { name: '删除笔记', exact: true }).click();
  await page.getByRole('button', { name: /^最近删除/ }).click();
  await expect(page.locator('.trash-banner')).toContainText('恢复后即可继续编辑'); await noEnglishUI(page);
  await page.locator('.note-card.selected').click({ button: 'right' }); await page.getByRole('menuitem', { name: '恢复笔记', exact: true }).click();
  await expect(page.getByText('笔记已恢复', { exact: true })).toBeVisible();
});

test('brushes, shapes, colors, text inspectors, resize labels and PNG exports are localized', async ({ page }, testInfo) => {
  await newNote(page); await page.getByRole('button', { name: '标记', exact: true }).click();
  await page.getByRole('button', { name: '绘图工具', exact: true }).click();
  for (const name of ['笔','单线笔','马克笔','铅笔','蜡笔','钢笔','苇杆笔','水彩笔','橡皮擦']) await expect(page.getByRole('menuitemradio', { name, exact: true })).toBeVisible();
  await noEnglishUI(page); await page.getByRole('menuitemradio', { name: '橡皮擦', exact: true }).click();
  await page.getByRole('button', { name: '绘图工具', exact: true }).click();
  await expect(page.getByRole('button', { name: '对象橡皮擦' })).toBeVisible(); await expect(page.getByRole('button', { name: '像素橡皮擦' })).toBeVisible(); await noEnglishUI(page); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '形状', exact: true }).click();
  for (const shape of ['直线','箭头','矩形','圆角矩形','椭圆','对话气泡','星形','六边形']) await expect(page.getByRole('menuitem', { name: `添加${shape}`, exact: true })).toBeVisible();
  await noEnglishUI(page); await page.getByRole('menuitem', { name: '添加矩形', exact: true }).click();
  await expect(page.getByRole('button', { name: '调整右下角尺寸', exact: true })).toBeVisible();
  await noEnglishUI(page); await page.getByRole('button', { name: '删除选中对象', exact: true }).click();
  await page.getByRole('button', { name: '墨迹颜色', exact: true }).click(); await noEnglishUI(page);
  await page.getByRole('button', { name: '显示颜色…', exact: true }).click(); await noEnglishUI(page);
  await page.getByRole('button', { name: 'RGB 滑块', exact: true }).click();
  for (const color of ['红色','绿色','蓝色']) await expect(page.getByRole('slider', { name: `${color}通道` })).toBeVisible();
  await noEnglishUI(page); await page.getByRole('button', { name: '关闭颜色面板', exact: true }).click();
  await page.getByRole('button', { name: '添加文本', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '文本内容', exact: true })).toBeFocused();
  await page.getByRole('textbox', { name: '文本内容', exact: true }).fill('复习');
  await page.getByRole('button', { name: '文字格式', exact: true }).click();
  for (const style of ['粗体','斜体','下划线','删除线']) await expect(page.getByRole('button', { name: `绘图文字${style}`, exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: '字体', exact: true }).selectOption('PingFang SC');
  await noEnglishUI(page);
  await page.getByRole('button', { name: '绘图文字颜色选择器' }).click();
  await expect(page.getByRole('button', { name: '更多文字颜色' })).toBeVisible(); await noEnglishUI(page);
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: '取消绘图选择' }).click();
  await mkdir('artifacts', { recursive: true }); await page.screenshot({ path: `artifacts/chinese-markup-${testInfo.project.name}.png` });
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: '将绘图导出为 PNG' }).click(); expect((await download).suggestedFilename()).toBe('绘图.png');
  await saved(page); const original = await stored(page);
  await page.getByRole('button', { name: '语言', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Markup palette' })).toBeVisible();
  await page.getByRole('button', { name: 'Drawing tools', exact: true }).click(); await expect(page.getByRole('menuitemradio', { name: 'Eraser', exact: true })).toBeVisible();
  expect(await stored(page)).toEqual(original);
});

test('Chinese revision sections accept full-width intervals and preserve dates on language changes', async ({ page }, testInfo) => {
  await newNote(page); await body(page).press('ControlOrMeta+a');
  await page.getByRole('button', { name: '复习分节', exact: true }).click();
  await page.getByRole('button', { name: /^创建分节/ }).click();
  await page.getByRole('textbox', { name: '分节名称', exact: true }).fill('第一章');
  await page.getByRole('textbox', { name: '分节说明', exact: true }).fill('以首次完成时间为复习起点。');
  await fillCompletion(page, localInput(Date.now() - DAY * 4), true);
  await page.getByRole('textbox', { name: '提醒间隔', exact: true }).fill('０，７');
  await page.getByRole('button', { name: '创建分节', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('请输入 1 至 3650'); await noEnglishUI(page);
  await page.getByRole('textbox', { name: '提醒间隔', exact: true }).fill('３，７');
  await page.getByRole('button', { name: '创建分节', exact: true }).click(); await saved(page);
  const original = await stored(page);
  expect(original.content.attrs!.revisionSections[0].intervals).toEqual([3, 7]);
  await expect(page.getByRole('checkbox', { name: '在 3 天后复习第一章' })).not.toBeChecked();
  await noEnglishUI(page); await mkdir('artifacts', { recursive: true }); await page.screenshot({ path: `artifacts/chinese-revisions-${testInfo.project.name}.png` });
  await page.getByRole('button', { name: '语言', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Review 第一章 after 3 days' })).toBeVisible();
  expect(await stored(page)).toEqual(original);
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await page.getByRole('button', { name: /^复习提醒/ }).click(); await noEnglishUI(page);
  await expect(page.getByText('3 天复习', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: '标记为已复习', exact: true }).click();
  await expect(page.getByText('暂无逾期复习', { exact: true })).toBeVisible();
});

test('attachments and independent editor node views change language without changing user filenames', async ({ page }) => {
  await newNote(page);
  await page.getByLabel('选择附件', { exact: true }).setInputFiles({ name: '用户文件-original.txt', mimeType: 'text/plain', buffer: Buffer.from('原始内容') });
  await expect(page.getByRole('button', { name: '打开附件 用户文件-original.txt', exact: true })).toBeVisible();
  await expect(page.getByText('已添加附件', { exact: true })).toBeVisible(); await saved(page);
  await page.getByRole('button', { name: '语言', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open attachment 用户文件-original.txt', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await expect(page.getByRole('button', { name: '打开附件 用户文件-original.txt', exact: true })).toBeVisible();
  await noEnglishUI(page, ['用户文件-original.txt']);
});

test('controlled save errors and recovery prompts are localized and retry preserves Chinese text', async ({ page }) => {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put; let fail = true;
    IDBObjectStore.prototype.put = function(...args) { if (this.name === 'notes' && fail) { fail = false; throw new Error('Invalid note document'); } return put.apply(this, args); };
  });
  await body(page).press('ControlOrMeta+End'); await page.keyboard.insertText('测试保存错误');
  await expect(page.getByText('未保存', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('最新更改尚未保存。 笔记文档无效');
  await noEnglishUI(page); await page.getByRole('button', { name: '重新保存', exact: true }).click();
  await saved(page); await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload(); await expect(body(page)).toContainText('测试保存错误');
});
