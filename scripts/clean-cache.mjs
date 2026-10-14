import { rm } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const caches = ['src-tauri/target/', 'src-tauri/native/.build/', 'node_modules/.vite/', 'node_modules/.vite-temp/', 'node_modules/.cache/'];
for (const path of caches) {
  await rm(new URL(path, root), { recursive: true, force: true });
  console.log(`Cleared ${path}`);
}
