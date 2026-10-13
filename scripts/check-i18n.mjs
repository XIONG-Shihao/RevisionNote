import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const catalog = JSON.parse(readFileSync('src/i18n/zh-CN.json', 'utf8'));
const issues = [];
const tokens = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort().join(',');
for (const [key, value] of Object.entries(catalog)) {
  if (!value || !/\p{Script=Han}/u.test(value)) issues.push(`Missing Chinese translation: ${key}`);
  if (tokens(key) !== tokens(value)) issues.push(`Placeholder mismatch: ${key}`);
}
function walk(path) {
  for (const item of readdirSync(path, { withFileTypes: true })) {
    const file = join(path, item.name);
    if (item.isDirectory()) { if (file !== 'src/i18n') walk(file); continue; }
    if (!/\.tsx?$/.test(file)) continue;
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\bt\(\s*(["'])((?:\\.|(?!\1).)*)\1/g)) {
      if (!(match[2] in catalog)) issues.push(`${file}: missing catalog key ${match[2]}`);
    }
    for (const match of source.matchAll(/(?:aria-label|title|placeholder)="([A-Za-z][^"]*)"|(?:aria-label|title)=\{`[^`]*[A-Za-z][^`]*`\}/g)) issues.push(`${file}: untranslated label ${match[0]}`);
    if (/toLocale(?:Date|Time)?String\(undefined/.test(source)) issues.push(`${file}: date formatting ignores selected language`);
  }
}
walk('src');
// Dialog/menu strings share this catalog with Rust, not a second translation table.
const native = readFileSync('src-tauri/src/i18n.rs', 'utf8') + readFileSync('src-tauri/src/lib.rs', 'utf8');
for (const match of native.matchAll(/\blabel\("([^"]+)"\)|i18n::text\([^\n]+, "([^"]+)"\)/g)) {
  const key = match[1] ?? match[2]; if (!(key in catalog)) issues.push(`Rust: missing catalog key ${key}`);
}
if (issues.length) { console.error(issues.join('\n')); process.exit(1); }
console.log(`i18n audit passed: ${Object.keys(catalog).length} Chinese messages, matching placeholders, localized labels/dates, and shared native strings.`);
