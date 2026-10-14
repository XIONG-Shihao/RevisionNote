import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('textbox', { name: '笔记正文', exact: true })).toBeVisible();
});

test('four utility buttons align with the reminder row and language has icon-sized type in both languages', async ({ page }) => {
  for (const width of [1280,760]) {
    await page.setViewportSize({ width, height:840 });
    for (let language = 0; language < 2; language++) {
      const buttons=page.locator('.sidebar-utility-row > button');
      // Read all bounds in one frame: the resize listener may update the sidebar
      // between separate boundingBox calls immediately after viewport resizing.
      await expect.poll(() => page.locator('.sidebar-footer').evaluate(element => {
        const buttons = element.querySelectorAll('.sidebar-utility-row > button');
        const first = buttons[0].getBoundingClientRect(), last = buttons[3].getBoundingClientRect();
        const reminder = element.querySelector('.reminders-collection')!.getBoundingClientRect();
        return Math.max(Math.abs(first.left - reminder.left), Math.abs(last.right - reminder.right));
      })).toBeLessThan(.05);
      const first=(await buttons.first().boundingBox())!;
      expect(await buttons.first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize))).toBe(18);
      expect(await buttons.nth(1).locator('svg').evaluate(e=>e.getBoundingClientRect().height)).toBe(19);
      for (let i=1;i<4;i++) expect((await buttons.nth(i).boundingBox())!.y).toBe(first.y);
      await buttons.first().click();
    }
  }
});

test('switching languages never shifts utility columns at either sidebar limit, including maximum zoom', async ({ page }) => {
  const geometry = () => page.locator('.sidebar-utility-row').evaluate(root => {
    const origin = root.getBoundingClientRect();
    const round = (value: number) => Math.round(value * 1000) / 1000;
    return Array.from(root.querySelectorAll('button')).map(element => {
      const rect = element.getBoundingClientRect();
      return { x: round(rect.x - origin.x), width: round(rect.width), height: round(rect.height) };
    });
  });
  for (const width of [240, 440]) {
    await page.getByRole('separator').focus(); await page.keyboard.press(width === 240 ? 'Home' : 'End');
    await expect(page.getByRole('separator')).toHaveAttribute('aria-valuenow', String(width));
    for (const zoom of [50,100,130,250]) {
      await page.keyboard.press('Meta+0');
      for (let value = 100; value !== zoom; value += zoom > 100 ? 10 : -10) await page.keyboard.press(zoom > 100 ? 'Meta+=' : 'Meta+-');
      await expect(page.locator('.app-shell')).toHaveAttribute('data-app-zoom', String(zoom));
      const chinese = await geometry();
      await page.locator('.language-button').click();
      await expect(page.locator('.language-button')).toHaveText('中');
      expect(await geometry()).toEqual(chinese);
      await page.locator('.language-button').click();
      await expect(page.locator('.language-button')).toHaveText('EN');
      expect(await geometry()).toEqual(chinese);
      expect(await page.locator('.sidebar-utility-row').evaluate(root => root.scrollWidth <= root.clientWidth)).toBe(true);
    }
  }
});

test('dragging the divider respects limits, persists, adapts to window width and restores the preferred width', async ({ page }) => {
  const separator=page.getByRole('separator',{name:'调整笔记侧栏宽度'});
  const resize=async(x:number)=>{
    const box=(await separator.boundingBox())!;
    await page.mouse.move(box.x+box.width/2,box.y+180); await page.mouse.down();
    await page.mouse.move(x,box.y+180,{steps:5}); await page.mouse.up();
  };
  await resize(365); await expect(separator).toHaveAttribute('aria-valuenow','365');
  expect((await page.locator('.workspace').boundingBox())!.x).toBe(365);
  await page.reload(); await expect(separator).toHaveAttribute('aria-valuenow','365');
  await resize(900); await expect(separator).toHaveAttribute('aria-valuenow','440');
  await page.setViewportSize({width:760,height:840}); await expect(separator).toHaveAttribute('aria-valuenow','290');
  expect((await page.locator('.workspace').boundingBox())!.width).toBe(470);
  await page.setViewportSize({width:1280,height:840}); await expect(separator).toHaveAttribute('aria-valuenow','440');
  await resize(80); await expect(separator).toHaveAttribute('aria-valuenow','240');
  await separator.focus(); await page.keyboard.press('ArrowRight'); await expect(separator).toHaveAttribute('aria-valuenow','250');
  await page.keyboard.press('End'); await expect(separator).toHaveAttribute('aria-valuenow','440');
  await page.keyboard.press('Home'); await expect(separator).toHaveAttribute('aria-valuenow','240');
  const box=(await separator.boundingBox())!; await page.mouse.dblclick(box.x+4,box.y+150);
  await expect(separator).toHaveAttribute('aria-valuenow','286');
  await page.getByRole('button',{name:'隐藏侧栏'}).click(); await expect(separator).toHaveCount(0);
  await page.getByRole('button',{name:'显示侧栏'}).click(); await expect(separator).toHaveAttribute('aria-valuenow','286');
});

test('large and small app fonts keep controls reachable at the sidebar limits', async ({ page }, testInfo) => {
  const separator=page.getByRole('separator',{name:'调整笔记侧栏宽度'});
  await page.setViewportSize({width:760,height:840}); await separator.focus(); await page.keyboard.press('Home');
  for (let i=0;i<15;i++) await page.keyboard.press('Meta+=');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-zoom','250');
  for(const selector of ['.sidebar-header h1','.language-button','.search-field input']) {
    expect(await page.locator(selector).evaluate(e=>parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThan(25);
  }
  const controls=page.locator('.sidebar-utility-row');expect(await controls.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  await page.getByRole('button',{name:'纸张主题',exact:true}).click(); await expect(page.getByRole('menu',{name:'纸张主题'})).toBeVisible();await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'文字样式',exact:true}).click(); await expect(page.getByRole('menu',{name:'格式'})).toBeVisible(); await page.keyboard.press('Escape');
  await page.screenshot({path:`artifacts/app-zoom-large-${testInfo.project.name}.png`,animations:'disabled'});
  await page.keyboard.press('Meta+0'); for(let i=0;i<5;i++)await page.keyboard.press('Meta+-');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-zoom','50');
  expect(await page.locator('.language-button').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))).toBe(9);
  await page.setViewportSize({width:1280,height:840});await page.keyboard.press('Meta+0'); await separator.focus();await page.keyboard.press('ArrowRight');
  await page.screenshot({path:`artifacts/sidebar-layout-${testInfo.project.name}.png`,animations:'disabled'});
});
