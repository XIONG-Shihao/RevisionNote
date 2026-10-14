import { test, expect, type Page } from '@playwright/test';
async function nativeHarness(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('revision-notes-language', 'en');
    (window as any).isTauri = true;
    let serial = 0;
    const callbacks = new Map<number, (event: unknown) => void>(), handlers = new Map<string, number>();
    const note = (title: string) => ({ id: crypto.randomUUID(), title, text: title, content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] }] }, createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null });
    const state = (window as any).nativeAudioTest = { notes: [note('Original note'), note('Other note')], files: [] as any[], actions: [] as string[], quit: false, failSave: false, requestQuit: () => {}, hasQuitListener: () => false };
    (window as any).__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' } },
      transformCallback(callback: (event: unknown) => void) { const id = ++serial; callbacks.set(id, callback); return id; },
      unregisterCallback(id: number) { callbacks.delete(id); },
      async invoke(command: string, args: any) {
        if (command === 'list_notes') return new TextEncoder().encode(JSON.stringify(state.notes)).buffer;
        if (command === 'update_note_raw') {
          args = { note: JSON.parse(new TextDecoder().decode(args)) };
          if (state.failSave) { state.failSave = false; throw new Error('Disk unavailable'); }
          state.notes = state.notes.map((note: any) => note.id === args.note.id ? structuredClone(args.note) : note); return;
        }
        if (command === 'add_attachment') { const attachment = { id: crypto.randomUUID(), ...args, size: args.data.length }; state.files.push(attachment); return attachment; }
        if (command === 'read_attachment') return new Uint8Array(state.files.find((file: any) => file.id === args.id).data).buffer;
        if (command === 'native_audio') { state.actions.push(args.action); return args.action === 'stop' ? { data: Array.from(new TextEncoder().encode('native AAC bytes')) } : { status: args.action === 'start' ? 'recording' : 'cancelled' }; }
        if (command === 'plugin:event|listen') { handlers.set(args.event, args.handler); return ++serial; }
        if (command === 'quit_application' || command === 'plugin:window|destroy') { state.quit = true; return; }
      },
    };
    state.requestQuit = () => callbacks.get(handlers.get('request-quit')!)?.({ event: 'request-quit', payload: null, id: 0 });
    state.hasQuitListener = () => handlers.has('request-quit');
  });
  await page.goto('/'); await expect(page.getByRole('textbox', { name: 'Note body', exact: true })).toHaveText('Original note');
}
async function record(page: Page) {
  await page.getByRole('button', { name: 'Attachments', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Record Audio', exact: true }).click();
  await page.getByRole('button', { name: 'Start recording', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop recording', exact: true })).toBeVisible();
}
test('native quit finishes recording and flushes edited text and attachment before quitting', async ({ page }) => {
  await nativeHarness(page); await record(page);
  const body = page.getByRole('textbox', { name: 'Note body', exact: true });
  await body.press('ControlOrMeta+End'); await body.pressSequentially(' revised');
  await expect.poll(() => page.evaluate(() => (window as any).nativeAudioTest.hasQuitListener())).toBe(true);
  await page.evaluate(() => (window as any).nativeAudioTest.requestQuit());
  await expect.poll(() => page.evaluate(() => (window as any).nativeAudioTest.quit)).toBe(true);
  const result = await page.evaluate(() => { const state = (window as any).nativeAudioTest; return { actions: state.actions, text: state.notes[0].text, nodes: state.notes[0].content.content, files: state.files }; });
  expect(result.actions).toEqual(['start', 'stop']); expect(result.text).toContain(' revised');
  expect(result.nodes.filter((node: any) => node.type === 'attachment')).toHaveLength(1);
  expect(result.files).toHaveLength(1); expect(new TextDecoder().decode(new Uint8Array(result.files[0].data))).toBe('native AAC bytes');
});
test('a failed recording save can be retried without duplicating its attachment', async ({ page }) => {
  await nativeHarness(page); await record(page);
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await expect(page.getByLabel('Recording preview')).toBeVisible();
  await page.evaluate(() => (window as any).nativeAudioTest.failSave = true);
  await page.getByRole('button', { name: 'Add recording', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Retry save', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add recording', exact: true }).click();
  await expect(page.locator('.inline-audio-recorder')).toHaveCount(0);
  await expect(page.locator('.media-attachment audio')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).nativeAudioTest.files.length)).toBe(1);
  expect(await page.evaluate(() => (window as any).nativeAudioTest.notes[0].content.content.filter((node: any) => node.type === 'attachment').length)).toBe(1);
});
