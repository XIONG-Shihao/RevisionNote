import { test, expect, type Page } from '@playwright/test';
import type { Editor } from '@tiptap/core';

const documentBody = (page: Page) => page.locator('.tiptap');
async function layout(page: Page) {
  return documentBody(page).evaluate(root => {
    const origin = root.getBoundingClientRect();
    const round = (value: number) => Math.round(value * 1000) / 1000;
    return Array.from(root.querySelectorAll('h1,h2,h3,p,li,blockquote,pre,code,td,th,strong,em,a')).map(element => {
      const style = getComputedStyle(element), box = element.getBoundingClientRect();
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const characters = [];
      while (walker.nextNode()) {
        const node = walker.currentNode;
        for (let offset = 0; offset < (node.textContent?.length ?? 0); offset++) {
          const range = document.createRange(); range.setStart(node, offset); range.setEnd(node, offset + 1);
          const rect = range.getBoundingClientRect();
          characters.push([round(rect.x - origin.x), round(rect.y - origin.y), round(rect.width), round(rect.height)]);
        }
      }
      return { tag: element.tagName, font: style.fontFamily, size: style.fontSize, weight: style.fontWeight,
        spacing: style.letterSpacing, lineHeight: style.lineHeight,
        box: [round(box.x - origin.x), round(box.y - origin.y), round(box.width), round(box.height)], characters };
    });
  });
}

async function chromeLayout(page: Page) {
  return page.evaluate(() => {
    const typography = Array.from(document.querySelectorAll('.sidebar :is(h1,h2,strong,span,button,time), .revision-panel :is(h2,h3,strong,span,button,time,p,input,textarea,select,label,small)')).map(element => {
      const style = getComputedStyle(element);
      return { tag: element.tagName, class: element.className, font: style.fontFamily, size: style.fontSize,
        weight: style.fontWeight, spacing: style.letterSpacing, lineHeight: style.lineHeight,
        // Horizontal auto margins absorb translated label widths by design.
        padding: style.padding, verticalMargin: [style.marginTop, style.marginBottom], gap: style.gap };
    });
    const selectors = ['.sidebar', '.sidebar-header', '.sidebar-count', '.note-card', '.note-card strong', '.note-preview', '.note-preview > span',
      '.sidebar-footer', '.sidebar-utility-row', '.utility-button', '.revision-panel', '.revision-heading', '.section-create', '.section-count',
      '.section-title', '.section-jump', '.section-completed', '.section-description', '.section-disclosure', '.review-row input', '.review-row time',
      '.review-complete', '.section-actions', '.reminder-filter', '.reminder-filter button', '.reminder-open strong', '.reminder-open > span'];
    const boxes = selectors.flatMap(selector => Array.from(document.querySelectorAll(selector)).map(element => {
      const parent = element.closest('.sidebar,.revision-panel')!.getBoundingClientRect(), box = element.getBoundingClientRect();
      const round = (value: number) => Math.round(value * 1000) / 1000;
      return { selector, x: round(box.x - parent.x), width: round(box.width), height: round(box.height) };
    }));
    const userText = Array.from(document.querySelectorAll('.note-card strong, .note-preview > span, .section-jump strong, .section-description, .reminder-open strong, .reminder-open > span')).map(element => {
      const origin = element.getBoundingClientRect(), walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const characters = [];
      const round = (value: number) => Math.round(value * 1000) / 1000;
      while (walker.nextNode()) {
        const node = walker.currentNode;
        for (let offset = 0; offset < (node.textContent?.length ?? 0); offset++) {
          const range = document.createRange(); range.setStart(node, offset); range.setEnd(node, offset + 1);
          const rect = range.getBoundingClientRect();
          characters.push([round(rect.x - origin.x), round(rect.y - origin.y), round(rect.width), round(rect.height)]);
        }
      }
      return { text: element.textContent, characters };
    });
    const fields = Array.from(document.querySelectorAll('.section-form input, .section-form textarea, .section-form select')).map(element => {
      const box = element.getBoundingClientRect(), form = element.closest('.section-form')!.getBoundingClientRect();
      return { tag: element.tagName, x: box.x - form.x, width: box.width, height: box.height };
    });
    return { typography, boxes, userText, fields };
  });
}

for (const zoom of [100, 130]) {
  test(`sidebar, expanded sections, forms and global reminders keep typography and control geometry at ${zoom}%`, async ({ page }, testInfo) => {
    await page.addInitScript(value => {
      if (!localStorage.getItem('revision-notes-language')) localStorage.setItem('revision-notes-language', 'en');
      localStorage.setItem('revision-notes-zoom', String(value));
      localStorage.setItem('revision-notes-sidebar-width', '293');
    }, zoom);
    await page.goto('/'); await expect(documentBody(page)).toContainText('A little space for your thoughts');
    await documentBody(page).evaluate(element => {
      const editor = (element as HTMLElement & { editor: Editor }).editor;
      const finishedAt = new Date('2026-10-01T12:24:00+08:00').getTime();
      editor.commands.setContent({ type: 'doc', content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: '基础医学（一）：人体结构、细胞与组织 Anatomy' }] },
        { type: 'paragraph', attrs: { revisionIds: ['layout'] }, content: [{ type: 'text', text: '中英文混排的学习笔记，正文预览 Preview 0123456789。' }] },
      ] });
      editor.commands.command(({ tr }) => {
        tr.setDocAttribute('revisionSections', [
          { id: 'layout', name: '基础医学（一）：人体结构、细胞与组织 Anatomy', description: '中文说明与 English description 保持相同的字距和换行。', finishedAt, createdAt: finishedAt, intervals: [1,3,7,15,30], reviewed: {} },
        ]).setMeta('revisionMetadata', true);
        return true;
      });
    });
    await expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');
    const content = await documentBody(page).evaluate(element => (element as HTMLElement & { editor: Editor }).editor.getJSON());
    await documentBody(page).press('ControlOrMeta+a');
    await page.getByRole('button', { name: 'Revision sections', exact: true }).click();
    await page.locator('.section-disclosure').click();
    await expect(page.locator('.section-description')).toBeVisible();
    const compareLanguages = async (view: string, geometry = true) => {
      const english = await chromeLayout(page);
      await page.getByRole('button', { name: 'Language', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
      const chinese = await chromeLayout(page);
      await testInfo.attach(`${view}-locale-layout`, { contentType: 'application/json', body: JSON.stringify({ english, chinese }, null, 2) });
      expect(chinese.typography).toEqual(english.typography);
      expect(chinese.userText).toEqual(english.userText);
      expect(chinese.fields).toEqual(english.fields);
      if (geometry) expect(chinese.boxes).toEqual(english.boxes);
      expect(await documentBody(page).evaluate(element => (element as HTMLElement & { editor: Editor }).editor.getJSON())).toEqual(content);
      await page.getByRole('button', { name: '语言', exact: true }).click();
      expect((await chromeLayout(page)).typography).toEqual(english.typography);
    };
    await compareLanguages('expanded-section');
    await page.getByRole('button', { name: /^Edit section:/ }).click();
    // Translated guidance can legitimately wrap to different numbers of lines.
    // Form fonts and spacing must still agree, and every field keeps its width.
    await compareLanguages('edit-form', false);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.locator('.reminders-collection').click();
    await compareLanguages('overdue');
    await page.getByRole('button', { name: 'All scheduled', exact: true }).click();
    await compareLanguages('scheduled');
    await page.getByRole('button', { name: 'Language', exact: true }).click();
    await page.reload(); await expect(documentBody(page)).toContainText('Anatomy');
    await page.getByRole('button', { name: '复习分节', exact: true }).click();
    const chinese = await chromeLayout(page);
    await page.getByRole('button', { name: '语言', exact: true }).click();
    const english = await chromeLayout(page);
    expect(chinese).toEqual(english);
  });
}

for (const zoom of [100, 130]) {
  test(`UI language preserves every note glyph and line wrap at ${zoom}% zoom, including after reload`, async ({ page }, testInfo) => {
    await page.addInitScript(value => {
      if (!localStorage.getItem('revision-notes-language')) localStorage.setItem('revision-notes-language', 'en');
      localStorage.setItem('revision-notes-zoom', String(value));
    }, zoom);
    await page.goto('/');
    await expect(documentBody(page)).toContainText('A little space for your thoughts');
    await documentBody(page).evaluate(element => {
      const editor = (element as HTMLElement & { editor: Editor }).editor;
      editor.commands.setContent(`<h1>基础医学（一）：人体结构、细胞与组织</h1>
        <p>学习目标：建立从细胞到器官的人体结构框架，掌握解剖方位、膜转运和基本组织。建议每节先理解概念，再遮住答案自测。</p>
        <h2>01 · 解剖学的语言 Anatomy and physiology</h2>
        <h3>细胞与组织 Cellular structure</h3>
        <p>中文标点（括号），句号。 English punctuation (parentheses), text. <strong>重要概念</strong> <em>强调 emphasis</em> <a href="https://example.com">参考链接</a> <code>const cell = 1; // 细胞</code></p>
        <ul><li><p>人体可按化学、细胞、组织、器官、器官系统和个体六个层次理解。器官通常包含多种组织。</p></li></ul>
        <ol><li><p>标准解剖姿势：身体直立，面向前方。 Anatomical position.</p></li></ol>
        <blockquote><p>答案：不是。解剖学中的左右按患者自身确定。</p></blockquote>
        <pre><code>const organ = { cells: 10 };\n等宽字体 0123456789</code></pre>
        <table><tbody><tr><th><p>概念 Concept</p></th><th><p>说明 Explanation</p></th></tr><tr><td><p>组织</p></td><td><p>不同细胞形成组织。 Cells form tissues.</p></td></tr></tbody></table>`);
    });
    await expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');
    // Leave a small amount of room after this title. The old locale-specific
    // spacing made it wrap onto a second line at the same available width.
    const dimensions = await documentBody(page).evaluate(element => {
      const range = document.createRange(); range.selectNodeContents(element.querySelector('h1')!);
      return { body: element.getBoundingClientRect().width, title: range.getBoundingClientRect().width };
    });
    await page.setViewportSize({ width: Math.ceil(1280 - dimensions.body + dimensions.title + 8), height: 840 });
    await expect.poll(() => documentBody(page).locator('h1').evaluate(element =>
      element.clientHeight / parseFloat(getComputedStyle(element).lineHeight))).toBeCloseTo(1, 1);
    const content = await documentBody(page).evaluate(element => (element as HTMLElement & { editor: Editor }).editor.getJSON());
    const english = await layout(page);
    await page.getByRole('button', { name: 'Language', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    const chinese = await layout(page);
    await testInfo.attach('locale-typography', { contentType: 'application/json', body: JSON.stringify({ english, chinese }, null, 2) });
    expect(chinese).toEqual(english);
    for (const element of ['pre', 'code']) await expect(documentBody(page).locator(element).first()).toHaveCSS('font-family', /SFMono-Regular.*Consolas.*monospace/);
    expect(await documentBody(page).evaluate(element => (element as HTMLElement & { editor: Editor }).editor.getJSON())).toEqual(content);
    await page.reload(); await expect(documentBody(page).locator('h1')).toHaveText('基础医学（一）：人体结构、细胞与组织');
    expect(await layout(page)).toEqual(english);
    await page.getByRole('button', { name: '语言', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await layout(page)).toEqual(english);
    expect(await documentBody(page).evaluate(element => (element as HTMLElement & { editor: Editor }).editor.getJSON())).toEqual(content);
  });
}
