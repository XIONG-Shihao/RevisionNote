// Serve normal compiled assets only to prove that ordinary browsers cannot start
// the app. The temporary loopback listener closes even if an assertion fails.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium, webkit } from '@playwright/test';

const root = resolve('dist/web');
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml' };
const config = JSON.parse(await readFile('src-tauri/tauri.conf.json', 'utf8'));
assert.equal(config.build.devUrl, undefined);
assert.equal(config.build.beforeDevCommand, 'npm run build');
assert(!/https?:\/\/(?:localhost|127\.0\.0\.1):|wss?:/.test(config.app.security.csp));
const server = createServer(async (request, response) => {
  const path = resolve(root, '.' + new URL(request.url, 'http://localhost').pathname);
  if (path !== root && !path.startsWith(root + sep)) { response.writeHead(403).end(); return; }
  try {
    const file = path === root ? resolve(root, 'index.html') : path;
    response.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
    response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
try {
  for (const [name, engine] of Object.entries({ chromium, webkit })) {
    const browser = await engine.launch({ headless:true });
    try {
      for (const language of ['en', 'zh-CN']) {
        const context = await browser.newContext();
        try {
          await context.addInitScript(language => localStorage.setItem('revision-notes-language', language), language);
          const page = await context.newPage();
          const errors = []; page.on('pageerror', error => errors.push(error.message));
          await page.goto(url);
          const expected = language === 'en' ? 'Open Revision Notes.app to use your notes.' : '请打开 Revision Notes.app 使用笔记。';
          await page.waitForFunction(expected => document.getElementById('root')?.textContent === expected, expected);
          assert.equal(await page.locator('.tiptap, .notes-sidebar, .revision-panel').count(), 0);
          assert.deepEqual(await page.evaluate(() => indexedDB.databases()), []);
          assert.deepEqual(errors, []);
          console.log(`${name} ${language}: desktop-only gate passed; no editor or browser database`);
        } finally { await context.close(); }
      }
    } finally { await browser.close(); }
  }
} finally { await new Promise(resolve => server.close(resolve)); }
