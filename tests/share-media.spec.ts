import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

const body = (page: Page) => page.getByRole('textbox', { name: 'Note body', exact: true });
const saved = (page: Page) => expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');
async function seed(page: Page) {
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await expect(body(page)).toHaveText(''); await expect(body(page)).toHaveAttribute('contenteditable', 'true');
  await body(page).evaluate(element => {
    (element as HTMLElement & { editor: import('@tiptap/core').Editor }).editor.commands.setContent({ type: 'doc', content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: '分享与附件测试' }] },
      { type: 'paragraph', content: [{ type: 'text', text: '中文知识要点。', marks: [{ type: 'bold' }] }, { type: 'text', text: '斜体内容', marks: [{ type: 'italic' }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Reference', marks: [{ type: 'link', attrs: { href: 'https://example.com/reference' } }] }] },
      { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: '已复习' }] }] }] },
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '细胞' }] }] }, { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '组织' }] }] }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: '末尾内容保持完整。' }] },
      { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: '引用内容' }] }] },
      { type: 'codeBlock', content: [{ type: 'text', text: 'sample code' }] },
    ] });
  }); await saved(page);
}
async function records(page: Page) {
  await saved(page);
  return page.evaluate(() => new Promise(resolve => { const open = indexedDB.open('revision-notes'); open.onsuccess = () => { const request = open.result.transaction('notes').objectStore('notes').getAll(); request.onsuccess = () => { resolve(request.result); open.result.close(); }; }; }));
}
async function download(page: Page, label: string) {
  await page.getByRole('button', { name: 'Share note', exact: true }).click();
  const pending = page.waitForEvent('download'); await page.getByRole('menuitem', { name: label, exact: true }).click();
  const result = await pending; return { name: result.suggestedFilename(), data: await readFile((await result.path())!) };
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('revision-notes-language', 'en'));
  await page.goto('/'); await expect(body(page)).toContainText('A little space for your thoughts');
});

test('standalone share and the six tools stay fixed through panel toggling; section width and compact labels stay consistent', async ({ page }) => {
  await seed(page);
  await body(page).press('ControlOrMeta+a');
  const pill = page.locator('.toolbar-pill'), share = page.locator('.share-trigger');
  const initial = await pill.boundingBox(), shareBefore = await share.boundingBox();
  await expect(pill.locator('.share-trigger')).toHaveCount(0);
  expect(shareBefore!.x).toBeGreaterThan(initial!.x + initial!.width);
  await page.getByRole('button', { name: 'Revision sections', exact: true }).click();
  await expect(pill).toHaveCount(1); expect(await pill.boundingBox()).toEqual(initial); expect(await share.boundingBox()).toEqual(shareBefore);
  const panel = page.locator('.revision-panel');
  await expect(panel).not.toContainText('Finish once. Remember later.');
  await expect(panel).not.toContainText('Select text to include its whole paragraphs.');
  await expect(panel).not.toContainText('Select paragraphs in the note to get started.');
  await page.getByRole('button', { name: /^Create section/ }).click();
  await page.getByRole('textbox', { name: 'Section name', exact: true }).fill('宽度一致的分节');
  await page.getByRole('button', { name: 'Create section', exact: true }).click(); await saved(page);
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  const name = page.getByRole('button', { name: '宽度一致的分节', exact: true });
  const widths = async () => page.locator('.revision-scroll').evaluate(element => [...element.querySelectorAll('.section-create,.revision-card')].map(child => child.getBoundingClientRect().width));
  const expanded = await widths();
  await expect(panel.locator('.section-completed')).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  await expect(panel).not.toContainText('首次完成于');
  await page.getByRole('button', { name: '收起分节：宽度一致的分节', exact: true }).click();
  expect(await widths()).toEqual(expanded); expect(expanded[0]).toBe(expanded[1]);
  await name.click(); expect(await widths()).toEqual(expanded);
  await page.getByRole('button', { name: '关闭复习面板', exact: true }).click();
  expect(await pill.boundingBox()).toEqual(initial); expect(await share.boundingBox()).toEqual(shareBefore);
});

test('attachment menu offers media, audio and file; browser media picker restricts types and all labels localize', async ({ page }) => {
  await page.getByRole('button', { name: 'Attachments', exact: true }).click();
  await expect(page.getByRole('menu', { name: 'Attachments' }).getByRole('menuitem')).toHaveText(['Choose Photo or Video', 'Record Audio', 'Attach File']);
  const chooser = page.waitForEvent('filechooser'); await page.getByRole('menuitem', { name: 'Choose Photo or Video', exact: true }).click();
  await chooser; await expect(page.getByLabel('Choose attachments', { exact: true })).toHaveAttribute('accept', 'image/*,video/*');
  await page.getByRole('button', { name: 'Attachments', exact: true }).click();
  const fileChooser = page.waitForEvent('filechooser'); await page.getByRole('menuitem', { name: 'Attach File', exact: true }).click();
  await fileChooser; await expect(page.getByLabel('Choose attachments', { exact: true })).toHaveAttribute('accept', '');
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await page.getByRole('button', { name: '附件', exact: true }).click();
  await expect(page.getByRole('menu', { name: '附件' }).getByRole('menuitem')).toHaveText(['选择照片或视频', '录制音频', '附加文件']);
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: '分享笔记', exact: true }).click();
  await expect(page.getByRole('menu', { name: '分享笔记' }).getByRole('menuitem')).toHaveText(['存为 Markdown', '存为 DOCX', '存为 PDF', '将 PDF 发送到微信']);
});

test('Markdown and DOCX exports contain Chinese text, formatting, checklist, table and link without saving edits', async ({ page }) => {
  await seed(page); const before = await records(page);
  const markdown = await download(page, 'Save as Markdown'); expect(markdown.name).toBe('分享与附件测试.md');
  const text = markdown.data.toString('utf8');
  expect(text).toContain('# 分享与附件测试'); expect(text).toContain('**中文知识要点。**'); expect(text).toContain('- [x] 已复习'); expect(text).toContain('| 细胞 | 组织 |'); expect(text).toContain('https://example.com/reference');
  const docx = await download(page, 'Save as DOCX'); expect(docx.name).toBe('分享与附件测试.docx');
  const zip = unzipSync(docx.data), xml = strFromU8(zip['word/document.xml']), links = strFromU8(zip['word/_rels/document.xml.rels']);
  for (const value of ['中文知识要点。', '末尾内容保持完整。', '细胞', '组织', '☑']) expect(xml).toContain(value);
  expect(xml).toContain('<w:b'); expect(xml).toContain('<w:i'); expect(xml).toContain('<w:tbl>'); expect(links).toContain('https://example.com/reference');
  expect(xml).toContain('Courier New'); expect(xml).toContain('<w:ind'); expect(xml).toContain('引用内容');
  expect(await records(page)).toEqual(before);
});

test('image and whole-body drawing are present in Markdown assets, DOCX media, and a multi-page PDF', async ({ page }, testInfo) => {
  await seed(page);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5xkAAAAASUVORK5CYII=', 'base64');
  await page.getByLabel('Choose attachments', { exact: true }).setInputFiles({ name: '图'.repeat(80) + '.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.attachment-node img')).toBeVisible();
  await body(page).evaluate(element => {
    const editor = (element as HTMLElement & { editor: import('@tiptap/core').Editor }).editor;
    const stroke = { id: 'ink', tool: 'monoline', color: '#ff0000', width: 8, opacity: 1, points: [{ x: 100, y: 200 }, { x: 400, y: 260 }] };
    const content = editor.getJSON();
    content.content!.push({ type: 'drawing', attrs: { id: 'migrated-drawing', document: { width: 1000, height: 650, paper: 'plain', strokes: [stroke] } } });
    content.attrs = { ...content.attrs, pageInk: { width: 1000, height: 1800, paper: 'plain', strokes: [stroke], legacyIds: ['migrated-drawing'] } };
    editor.commands.setContent(content);
    editor.commands.command(({ tr }) => { tr.setDocAttribute('pageInk', content.attrs!.pageInk); return true; });
  }); await saved(page); const before = await records(page);
  const markdown = await download(page, 'Save as Markdown'), zip = unzipSync(markdown.data);
  expect(markdown.name).toBe('分享与附件测试.zip'); expect(Object.keys(zip).some(name => name.includes('图') && name.endsWith('.png'))).toBe(true); expect(Object.keys(zip)).toContain('分享与附件测试.assets/markup.png');
  expect(Object.keys(zip).some(name => name.includes('migrated-drawing.png'))).toBe(false);
  for (const name of Object.keys(zip)) expect(Buffer.byteLength(name.split('/').at(-1)!)).toBeLessThanOrEqual(255);
  const docx = unzipSync((await download(page, 'Save as DOCX')).data);
  expect(Object.keys(docx).filter(name => name.startsWith('word/media/')).length).toBeGreaterThanOrEqual(2);
  const pdf = await download(page, 'Save as PDF'); expect(pdf.name).toBe('分享与附件测试.pdf'); expect(pdf.data.subarray(0, 4).toString()).toBe('%PDF');
  expect((pdf.data.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
  await page.screenshot({ path: `artifacts/share-export-${testInfo.project.name}.png`, animations: 'disabled' });
  expect(await records(page)).toEqual(before);
});

async function fakeMicrophone(page: Page, denied = false) {
  await page.evaluate(denied => {
    const state = { calls: 0, stops: 0 }; (window as any).microphoneTest = state;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => { state.calls++; if (denied) throw new DOMException('Denied', 'NotAllowedError'); return { getTracks: () => [{ stop: () => state.stops++ }] }; } }, configurable: true });
    class Recorder {
      static isTypeSupported() { return true; }
      state = 'inactive'; mimeType = 'audio/mp4'; onstop?: () => void; ondataavailable?: (event: { data: Blob }) => void;
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['test audio bytes'], { type: this.mimeType }) }); this.onstop?.(); }
    }
    Object.defineProperty(window, 'MediaRecorder', { value: Recorder, configurable: true });
  }, denied);
}
test('record audio requests the mic only on start, supports preview and insert, saves bytes and releases the mic', async ({ page }) => {
  await seed(page); await fakeMicrophone(page);
  await page.getByRole('button', { name: 'Attachments', exact: true }).click(); await page.getByRole('menuitem', { name: 'Record Audio', exact: true }).click();
  expect(await page.evaluate(() => (window as any).microphoneTest.calls)).toBe(0);
  await page.getByRole('button', { name: 'Start recording', exact: true }).click(); await expect(page.getByRole('button', { name: 'Stop recording', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click(); await expect(page.getByLabel('Recording preview')).toBeVisible();
  expect(await page.evaluate(() => (window as any).microphoneTest.stops)).toBe(1);
  await page.getByRole('button', { name: 'Add recording', exact: true }).click(); await saved(page);
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.locator('.media-attachment audio')).toBeVisible();
  await page.reload(); await expect(page.locator('.media-attachment audio')).toBeVisible();
  expect(await page.evaluate(() => new Promise(resolve => { const open = indexedDB.open('revision-notes'); open.onsuccess = () => { const request = open.result.transaction('attachments').objectStore('attachments').getAll(); request.onsuccess = () => { resolve(new TextDecoder().decode(request.result[0].data)); open.result.close(); }; }; }))).toBe('test audio bytes');
});

test('denied microphone errors localize and cancelling recording keeps the note unchanged', async ({ page }) => {
  await seed(page); const before = await records(page); await fakeMicrophone(page, true);
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await page.getByRole('button', { name: '附件', exact: true }).click(); await page.getByRole('menuitem', { name: '录制音频', exact: true }).click();
  await page.getByRole('button', { name: '开始录音', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('麦克风访问被拒绝');
  await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0); expect(await records(page)).toEqual(before);
});

test('closing while microphone access is pending releases the eventual stream and creates no attachment', async ({ page }) => {
  await seed(page); const before = await records(page);
  await page.evaluate(() => {
    (window as any).lateMicStops = 0;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => new Promise(resolve => (window as any).resolveMic = () => resolve({ getTracks: () => [{ stop: () => (window as any).lateMicStops++ }] })) }, configurable: true });
  });
  await page.getByRole('button', { name: 'Attachments', exact: true }).click(); await page.getByRole('menuitem', { name: 'Record Audio', exact: true }).click();
  await page.getByRole('button', { name: 'Start recording', exact: true }).click();
  await expect(page.getByText('Opening microphone…', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close audio recorder', exact: true }).click();
  await page.evaluate(() => (window as any).resolveMic());
  await expect.poll(() => page.evaluate(() => (window as any).lateMicStops)).toBe(1);
  await expect(page.locator('.media-attachment')).toHaveCount(0); expect(await records(page)).toEqual(before);
});

test('WeChat preview prepares a PDF and lets the user choose the recipient without sending automatically', async ({ page }) => {
  await seed(page); const before = await records(page);
  const pdf = await download(page, 'Send PDF to WeChat'); expect(pdf.data.subarray(0, 4).toString()).toBe('%PDF');
  await expect(page.getByRole('dialog', { name: 'Send PDF to WeChat', exact: true })).toContainText('choose a chat');
  await page.getByRole('button', { name: 'Done', exact: true }).click(); await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await records(page)).toEqual(before);
});

test('recording stays inside the body while text remains editable and switching saves audio to its original note', async ({ page }) => {
  await seed(page); await fakeMicrophone(page);
  const beforeRecording = await body(page).boundingBox();
  await page.getByRole('button', { name: 'Attachments', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Record Audio', exact: true }).click();
  expect((await body(page).boundingBox())!.y).toBe(beforeRecording!.y);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.note-surface .inline-audio-recorder')).toBeVisible();
  await page.getByRole('button', { name: 'Start recording', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop recording', exact: true })).toBeVisible();
  await expect(body(page)).toHaveAttribute('contenteditable', 'true');
  await body(page).press('ControlOrMeta+End'); await body(page).pressSequentially('边录音边编辑，最后补充。');
  await expect(body(page)).toContainText('边录音边编辑，最后补充。');
  await page.getByRole('button', { name: 'Open note: A little space for your thoughts', exact: true }).click();
  await expect(body(page)).toContainText('A little space for your thoughts');
  await expect.poll(() => page.evaluate(() => (window as any).microphoneTest.stops)).toBe(1);
  await saved(page);
  await expect(page.locator('.media-attachment')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open note: 分享与附件测试', exact: true }).click();
  await expect(body(page)).toContainText('边录音边编辑，最后补充。');
  await expect(page.locator('.media-attachment audio')).toHaveCount(1);
  await page.reload(); await expect(page.locator('.media-attachment audio')).toHaveCount(1);
  await expect(body(page)).toContainText('边录音边编辑，最后补充。');
});

test('closing an active recording saves it once, preserves edits and releases the microphone', async ({ page }) => {
  await seed(page); await fakeMicrophone(page);
  await page.getByRole('button', { name: 'Attachments', exact: true }).click(); await page.getByRole('menuitem', { name: 'Record Audio', exact: true }).click();
  await page.getByRole('button', { name: 'Start recording', exact: true }).click(); await expect(page.getByRole('button', { name: 'Stop recording', exact: true })).toBeVisible();
  await body(page).press('ControlOrMeta+End'); await body(page).pressSequentially('保留编辑');
  await page.getByRole('button', { name: 'Close audio recorder', exact: true }).click();
  await expect(page.locator('.inline-audio-recorder')).toHaveCount(0); await saved(page);
  await expect(page.locator('.media-attachment audio')).toHaveCount(1); await expect(body(page)).toContainText('保留编辑');
  expect(await page.evaluate(() => (window as any).microphoneTest.stops)).toBe(1);
});

test('empty recordings report an error and release the microphone without changing content', async ({ page }) => {
  await seed(page); await fakeMicrophone(page);
  await page.evaluate(() => {
    const original = (window as any).MediaRecorder.prototype.stop;
    (window as any).MediaRecorder.prototype.stop = function () { this.ondataavailable = undefined; original.call(this); };
  });
  const before = await records(page);
  await page.getByRole('button', { name: 'Attachments', exact: true }).click(); await page.getByRole('menuitem', { name: 'Record Audio', exact: true }).click();
  await page.getByRole('button', { name: 'Start recording', exact: true }).click(); await expect(page.getByRole('button', { name: 'Stop recording', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('No audio was recorded');
  expect(await page.evaluate(() => (window as any).microphoneTest.stops)).toBe(1);
  expect(await records(page)).toEqual(before);
});
