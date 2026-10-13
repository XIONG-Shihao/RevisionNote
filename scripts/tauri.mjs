import { spawnSync } from 'node:child_process';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const result = spawnSync(resolve(root, 'node_modules/.bin/tauri'), args, { cwd: root, stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
if (args[0] === 'build' && !args.includes('--no-bundle') && process.platform === 'darwin') {
  const profile = args.includes('--debug') ? 'debug' : 'release';
  const staging = resolve(process.env.CARGO_TARGET_DIR ?? resolve(root, 'src-tauri/target'), profile, 'bundle/macos');
  const output = resolve(root, 'dist');
  await mkdir(output, { recursive: true });
  const apps = (await readdir(staging)).filter(name => name.endsWith('.app'));
  for (const name of apps) {
    await rm(resolve(output, name), { recursive: true, force: true });
    await rename(resolve(staging, name), resolve(output, name));
    const signature = spawnSync('codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', resolve(output, name)], { stdio: 'inherit' });
    if (signature.status !== 0) throw new Error('Local application signing failed');
    console.log(`Application: ${resolve(output, name)}`);
  }
  // These are generated bundles of this project, not user applications.
  for (const other of ['debug', 'release']) {
    await rm(resolve(root, 'src-tauri/target', other, 'revision-notes'), { force: true });
    const directory = resolve(root, 'src-tauri/target', other, 'bundle/macos');
    for (const name of await readdir(directory).catch(() => [])) {
      if (name === 'Revision Notes.app' || name === 'candidate app.app') await rm(resolve(directory, name), { recursive: true, force: true });
    }
  }
}
