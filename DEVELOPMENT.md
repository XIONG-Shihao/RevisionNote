# Development

Build, test, and maintenance guidance for Revision Notes. Start with [README.md](README.md) for prerequisites; see [ARCHITECTURE.md](ARCHITECTURE.md) for implementation details and [FEATURES.md](FEATURES.md) for product behavior.

## Native development

```sh
npm ci
npm run dev
```

`npm run dev` invokes the Tauri wrapper, builds frontend assets, and starts the native app using those embedded assets. It does not start Vite or another web server. Restart the development app to apply frontend changes. `npm run tauri dev` is an equivalent entry point for direct Tauri CLI use.

## Building and packaging

```sh
npm run build       # TypeScript check and frontend build
npm run build:app   # Frontend build and packaged native app
```

Frontend assets go to `dist/web/`; macOS apps go to `dist/`. Rebuilding the frontend preserves packaged applications. The native wrapper moves the completed bundle to `dist/Revision Notes.app`, signs it locally, and removes this project's obsolete release/debug bundles from staging directories. The current configuration targets macOS `.app`; Windows/Linux require platform-specific bundle targets and testing.

### Historical candidate

```sh
npm run build:candidate
```

This rebuilds `dist/candidate app.app` from the Git tag `candidate-2026-10-13-2252`, recovered from the source version completed on October 13, 2026 at 22:52:47 (Asia/Singapore). The historical app preserves that version's layout and behavior; only its packaging name changes. `dist/candidate-source.json` records its source commit and recovery metadata. The candidate is a historical reference, not the current release.

### Build cache cleanup

```sh
npm run clean:cache
```

This clears the project's Rust, Swift, and frontend build caches. It preserves packaged apps in `dist/`, installed dependencies, Git history, and saved notes. The next native build recompiles dependencies.

## Verification

```sh
npm run build
npm run check:i18n
npm run test:rust
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
swift test --package-path src-tauri/native
npx playwright install chromium webkit
npm test
npm run check:desktop-only
```

The Swift tests require macOS. Rust tests cover SQLite reopen persistence, exact attachment bytes, native import, trash/restore, invalid inputs, reordered/duplicate section IDs, and immutable completion dates after content removal and reopen. Swift tests cover native menu localization.

Playwright runs Chromium and WebKit fixtures. Coverage includes rich-text editing, links, tables, brushes/shapes, erasers, selection/movement/resizing, text styling, color controls, ruler snapping, PNG/PDF/export bytes, photo markup, real media playback, recording lifecycle, persistence, trash/restore, reminders, zoom, and narrow layouts. The i18n suite checks both languages, typography/layout invariance, language persistence, unchanged note JSON/dates, interval parsing, accessible labels, and save-error recovery. `check:i18n` audits catalog coverage, interpolation placeholders, labels, dates, and shared native strings.

`check:desktop-only` builds normal assets, temporarily serves them to disposable browser contexts, and verifies that the desktop-only notice appears without an editor or IndexedDB database. It closes its loopback listener afterward. Native manual checks should also cover startup, actual SQLite saving, drawing persistence across quit/reopen, native media/file pickers, and export dialogs.

## Browser test fixture

Ordinary builds cannot start the app in a browser. Browser tests explicitly enable `VITE_BROWSER_TEST=true`:

```sh
npm run test:serve          # Temporary Vite test server, loopback port 1420
npm run build:test-fixture  # Compiled frontend with browser fixture enabled
```

Playwright manages its own test server with `reuseExistingServer: false`. Stop any manually started fixture server afterward. This mode uses separate browser IndexedDB and cannot access native SQLite. Neither `npm run dev` nor `npm run build:app` enables it. Rebuild normal assets before packaging or running desktop-only checks.

Test fixture behavior differs where native integrations are unavailable:

| Operation | Native macOS app | Browser fixture |
| --- | --- | --- |
| Text context menu | Existing system operations plus link commands | Undo/redo, cut/copy/paste, select-all, and link commands |
| Photo/video selection | System Photos picker | Filtered file chooser |
| Audio capture | Native macOS audio interface | `MediaRecorder` |
| Open attachment | Disposable copy in the default application | Download |
| Markdown with assets | Sibling note-title `.assets` folder | ZIP download |
| PDF | Paginated WebKit print rendering with selectable text | Image-based pages |
| PNG export | Native save dialog | Download |

## Performance benchmarks

Current implementation status, the latest recorded measurements, and evidence links are in the root [PERFORMANCE.md](PERFORMANCE.md):

- [Frontend large-note performance](PERFORMANCE.md#frontend-benchmark): indexing, rendering, viewport loading, and browser saves.
- [Actual macOS performance](PERFORMANCE.md#native-macos-benchmark): native process startup, protocol transfers, validation, and SQLite saving.

The browser benchmark creates disposable contexts containing generated notes, drawings, images, and audio. It never seeds the desktop database. Use the explicit test-fixture build, serve `dist/web`, and run:

```sh
# In one terminal:
npm run build:test-fixture
npx vite preview --host 127.0.0.1 --port 1431 --strictPort

# In another terminal:
PERF_RUNS=5 node scripts/benchmark-large-note.mjs http://127.0.0.1:1431 after
```

`PERF_RUNS` controls measured repetitions (default five, plus one excluded warm-up); `PERF_ENGINES` selects Chromium/WebKit. Stop the temporary server afterward. Run builds and benchmarks sequentially to avoid CPU contention.

The native benchmark shares the same generated note but uses identifier `com.shihao.revisionnotes.benchmark`, which selects a separate application data folder. Its Rust feature rejects the regular data path. **Quit the benchmark app before each fixture reset.**

```sh
node scripts/prepare-native-benchmark.mjs after 0
npm run benchmark:native:build
```

Open `dist/Revision Notes Benchmark.app`, perform the UI case described in the [native benchmark procedure](PERFORMANCE.md#procedure), and quit. Prepare runs 1, 2, and 3 while the app is closed, without rebuilding between runs. Metrics append to the isolated data folder's `metrics.jsonl`; run 0 is an excluded warm-up. Timing hooks and the fixed test clock compile only into the explicitly selected benchmark build. Do not use existing personal notes as benchmark fixtures.

## Project map

| Path | Purpose |
| --- | --- |
| `src/main.tsx` | Desktop-only startup gate and app mounting |
| `src/App.tsx` | Note list, search, autosave, and lifecycle |
| `src/components/NoteEditor.tsx` | Rich-text editor and paste/drop handling |
| `src/components/Toolbar.tsx` | Formatting and table controls |
| `src/components/AttachmentNode.tsx` | Inline attachment rendering |
| `src/storage.ts` | Native bridge, browser fixture storage, and save queue |
| `src/drawing/` | Editable drawings, palette, inspectors, and Canvas rendering |
| `src/revisions/` | Anchors, schedules, immutable dates, outlines, and revision panel |
| `src/i18n/` | Chinese catalog, language preference, dates/counts, and errors |
| `src/styles.css`, `src/header.css`, `src/themes.css` | Layout, toolbar, editor, and appearance |
| `src-tauri/src/store.rs` | SQLite persistence and storage tests |
| `src-tauri/src/lib.rs` | Native commands and safe quit handling |
| `src-tauri/src/i18n.rs` | Native menus and shared catalog lookup |
| `src-tauri/native/` | Swift native integrations and tests |
| `tests/` | Browser integration, model, layout, and regression checks |
| `scripts/check-i18n.mjs` | Translation/interpolation audit |
| `scripts/check-desktop-only.mjs` | Normal-build browser rejection checks |
| `scripts/tauri.mjs` | Native CLI and bundle output wrapper |
| `scripts/benchmark-*.mjs`, `scripts/prepare-native-benchmark.mjs` | Shared fixtures and performance tools |
| `PERFORMANCE.md` | Current performance profile and recorded measurements |
| `artifacts/` | Generated fixtures and raw performance measurements |
