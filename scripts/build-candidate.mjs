import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const revision = 'candidate-2026-10-13-2252';
const source = await mkdtemp(resolve(tmpdir(), 'revision-notes-candidate-'));
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (${result.status ?? result.signal})`);
  return result;
}
try {
  const archive = run('git', ['archive', revision], { stdio: 'pipe', maxBuffer: 20 * 1024 * 1024 }).stdout;
  run('tar', ['-xf', '-', '-C', source], { input: archive, stdio: ['pipe', 'inherit', 'inherit'] });
  await symlink(resolve(root, 'node_modules'), resolve(source, 'node_modules'), 'dir');
  run(resolve(root, 'node_modules/.bin/tauri'), ['build', '--config', 'candidate-build.json'], {
    cwd: source, env: { ...process.env, CARGO_TARGET_DIR: resolve(root, 'src-tauri/target') },
  });
  const output = resolve(root, 'dist');
  await mkdir(output, { recursive: true });
  const name = 'candidate app.app';
  await rm(resolve(output, name), { recursive: true, force: true });
  await rename(resolve(root, 'src-tauri/target/release/bundle/macos', name), resolve(output, name));
  run('codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', resolve(output, name)]);
  await rm(resolve(root, 'src-tauri/target/release/revision-notes'), { force: true });
  const commit = run('git', ['rev-parse', revision], { stdio: 'pipe' }).stdout.toString().trim();
  await writeFile(resolve(output, 'candidate-source.json'), JSON.stringify({
    sourceTurnCompletedAt: '2026-10-13T22:52:47+08:00', revision, commit,
    app: name, source: 'Recovered historical source; product name changed for packaging.',
  }, null, 2) + '\n');
  console.log(`Application: ${resolve(output, name)}`);
} finally {
  await rm(source, { recursive: true, force: true });
}
