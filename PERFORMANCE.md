# Performance

Large-note performance measurements recorded on October 14, 2026, on an Apple M5 Pro (Mac17,8), 64 GiB RAM, macOS 27. This report combines two successive optimization studies: [frontend rendering and browser saves](#frontend-benchmark), followed by [actual macOS startup and SQLite saves](#native-macos-benchmark).

The studies have different baselines, viewports, repetition counts, and storage backends. Compare before/after values within each study; browser timings are not native app timings. The results below retain their original measurements and validation history.

## Shared workload and isolation

The shared `scripts/benchmark-fixture.mjs` generates 500 revision sections, 1,501 text blocks, 50 inline drawings with 40 strokes each, 2,000 page-ink strokes, 42 deterministic PNG images (800 × 600), and 20 five-second mono 16 kHz PCM WAV clips. There are 4,000 unique strokes and 6.59 MB of initial note JSON. Opening markup projects the 2,000 older inline strokes into the page; adding one stroke/object brings the editing checks to 4,001 strokes.

Encoded media sizes differ because the same deterministic pixels use different PNG encodings:

| Fixture environment | Encoded image/audio bytes |
| --- | ---: |
| Chromium | 72.50 MB |
| WebKit | 74.34 MB |
| Native macOS | 72,399,870 bytes |

Browser fixtures use disposable contexts. The native benchmark uses a separate app identifier and data folder. The personal desktop database was never seeded or replaced; native verification only read it to compare note/attachment fingerprints. Each study describes its own isolation and timing procedure below.

## Frontend benchmark

This stage measures the browser frontend and IndexedDB test-fixture saves. It includes Chromium and WebKit results, rendering/resource work, and drawing/media checks.

Production frontend builds were served locally. Each revision/engine had one excluded warm-up and five measured runs, executed sequentially with the same fixture, 1280 × 840 viewport, device scale 1, 100% app zoom, English interface, and Asia/Singapore timezone. Reminder “now” was fixed to 2026-10-14 12:00 while the performance clock remained real.

These are browser frontend measurements, including IndexedDB test-fixture saves. They do not measure native Tauri IPC, SQLite writes, macOS window startup, or total process/GPU memory. Native storage and the rebuilt desktop app are checked separately.

Comparison revisions: `df16469` before the previous indexing changes; `16132c0` after those indexing changes; the final frontend optimization stage committed as `92107e1`.

### WebKit 27.2 (macOS app engine family)

Median milliseconds; lower is better.

| Operation | Before | Previous indexing | Final | Change vs before |
|---|---:|---:|---:|---:|
| Open editor and revision outlines | 838.0 | 790.0 | 411.0 | -51% |
| Open 500-section panel | 111.0 | 107.0 | 103.0 | -7% |
| Insert one character and save | 269.0 | 238.0 | 224.0 | -17% |
| Switch English → Chinese | 290.0 | 261.0 | 222.0 | -23% |
| Open markup / migrate legacy ink | 103.0 | 95.0 | 36.0 | -65% |
| Draw and save a 12-move stroke | 949.0 | 905.0 | 221.0 | -77% |
| Select all 4,001 strokes, move and save | 724.0 | 646.0 | 224.0 | -69% |
| Approach the last photo and decode | 35.0 | 28.0 | 62.0 | +77% |
| Start audio playback | 13.0 | 11.0 | 8.0 | -38% |
| Switch to the small note | 418.0 | 419.0 | 412.0 | -1% |
| Move cursor 10 times (two frames each) | 362.0 | 353.0 | 361.0 | -0% |

| Timing tail | Before median / maximum | Final median / maximum |
|---|---:|---:|
| Open editor and revision outlines | 838.0 / 854.0 | 411.0 / 426.0 |
| Insert one character and save | 269.0 / 273.0 | 224.0 / 227.0 |
| Draw and save a 12-move stroke | 949.0 / 958.0 | 221.0 / 222.0 |
| Select all 4,001 strokes, move and save | 724.0 / 728.0 | 224.0 / 234.0 |
| Longest frame gap during drawing, including save | 265.0 / 270.0 | 90.0 / 94.0 |

### Chromium 156.0.8078.4

Median milliseconds; lower is better.

| Operation | Before | Previous indexing | Final | Change vs before |
|---|---:|---:|---:|---:|
| Open editor and revision outlines | 558.3 | 506.3 | 340.3 | -39% |
| Open 500-section panel | 61.2 | 54.3 | 44.3 | -28% |
| Insert one character and save | 140.1 | 115.7 | 113.3 | -19% |
| Switch English → Chinese | 118.4 | 81.9 | 57.1 | -52% |
| Open markup / migrate legacy ink | 50.9 | 38.0 | 20.4 | -60% |
| Draw and save a 12-move stroke | 593.0 | 556.6 | 392.2 | -34% |
| Select all 4,001 strokes, move and save | 410.5 | 356.5 | 174.3 | -58% |
| Approach the last photo and decode | 19.5 | 21.5 | 40.7 | +109% |
| Start audio playback | 0.3 | 0.2 | 0.2 | -33% |
| Switch to the small note | 55.8 | 56.6 | 56.8 | +2% |
| Move cursor 10 times (two frames each) | 344.0 | 340.1 | 353.3 | +3% |

| Timing tail | Before median / maximum | Final median / maximum |
|---|---:|---:|
| Open editor and revision outlines | 558.3 / 573.2 | 340.3 / 341.3 |
| Insert one character and save | 140.1 / 143.3 | 113.3 / 114.9 |
| Draw and save a 12-move stroke | 593.0 / 600.4 | 392.2 / 405.2 |
| Select all 4,001 strokes, move and save | 410.5 / 425.2 | 174.3 / 183.3 |
| Longest frame gap during drawing, including save | 133.3 / 133.4 | 50.0 / 50.0 |

### Resource work and confirmed fixes

| Resource metric | Before | Final |
|---|---:|---:|
| Attachment blobs loaded at note opening | 62 | 2 |
| WebKit encoded blob bytes loaded at opening | 74.34 MB | 1.85 MB |
| Initial canvas backing pixels (DOM canvases) | 20.14 million | 0.764 million |
| WebKit paragraph rectangle reads during 10 cursor moves | 16,250 | 0 |
| WebKit canvas clears across the complete workload | 840 | 36 |

Canvas pixels and blob bytes measure allocated raster area and loaded asset data, not total memory usage. Ink layers, drawing gesture caches and browser internals can allocate additional memory.

- Images, audio and photo-markup backgrounds load when they approach the viewport. Loaded audio keeps its source when scrolling away or switching language. Media controls preload metadata.
- During a gesture, unchanged earlier strokes reuse a raster cache; only the current stroke is painted again. Moving, recoloring, undo, zoom and theme changes invalidate it. The regression test draws over 1,000 existing 30-point strokes and verifies fewer than 1,000 curve calls across eight movements, while retaining all saved points.
- Offscreen drawing canvases release raster buffers; migrated and actively edited drawings stop painting hidden previews. Saved vector data and layout space remain intact.
- Revision outlines resolve DOM blocks in one traversal, avoiding repeated positional searches through earlier siblings. Cursor transactions and identical attribute rewrites no longer trigger a full measurement.
- Anchor propagation visits merged changed ranges. Document metadata changes cannot split/join paragraphs and skip anchor traversal. Tests cover split/join, deletion, undo/redo, immutable dates and overlapping sections.
- Word counts reuse unchanged line counts independently for Chinese and English. Both languages match full Intl.Segmenter results.
- Rust protects completion dates with one section-ID index instead of searching all earlier sections for every section; reordered sections and duplicate rejection are tested.
- Offscreen revision cards defer layout/paint. PDF export loads original images and rasterizes saved vectors at their CSS dimensions even when preview buffers are released.

### Limits and tradeoffs

The last photo now pays its load/decode cost on approach: WebKit median 35 → 62 ms. Switching to a small note remained roughly unchanged (418 → 412 ms in WebKit). The ten-cursor test waits two animation frames after each move, giving it an approximately 333 ms floor; removing redundant work therefore does not materially change that elapsed time.

Large-note saves still serialize the complete 6.59 MB document. ProseMirror also rebuilds document views when root document metadata changes. These are remaining costs; the measurements do not establish smooth 60 fps for every operation or unlimited note sizes. The final WebKit drawing workload still has a median longest frame gap of 90 ms around editing/saving. Avoiding whole-document snapshots would require a separate storage/editor architecture change.

Drawing totals include automation round trips and twelve pointer moves, so they represent this repeatable workload rather than the latency of an individual pen event. The five-run maximum is reported instead of claiming a statistically robust p95.

### Validation

Final validation: 227 Chromium/WebKit checks passed; one WebKit live-timezone-emulation check was skipped because it requires Chromium CDP. Eight Rust storage tests and four Swift native-menu tests passed. TypeScript/production build, the 515-message i18n audit, Clippy with warnings denied, and the signed macOS bundle verification passed.

Native verification reopened the rebuilt app, checked its saved drawing and five-section reminder panel, switched English/Chinese, restored the original note and Chinese interface, and confirmed an identical hash of all 11 real note records. The historical candidate app binary is unchanged.

Regression checks cover lazy loading, real media playback, offscreen vector recovery, exported PDF images/drawings, language switching without content changes, cursor/metadata work, rendering-cache invalidation, erasers, shapes, undo/redo, date protection and reordered sections.

### Reproduction and raw samples

Build the chosen source revision with the explicit browser test-fixture flag and serve its compiled `dist/web` directory. Run builds and benchmarks sequentially. For example:

```sh
# In one terminal:
npm run build:test-fixture
npx vite preview --host 127.0.0.1 --port 1431 --strictPort

# In another terminal:
PERF_RUNS=5 PERF_SOURCE_REF=working-tree node scripts/benchmark-large-note.mjs http://127.0.0.1:1431 after
```

The benchmark generates its own note, images and audio in new browser contexts and closes each context afterward. It checks real image decode, five-second audio playback, 4,001 saved strokes, and unchanged first completion dates. Current sources require the explicit test-fixture build above; normal builds only run in the native app. Stop the temporary test server after benchmarking.

- [Pre-indexing samples](artifacts/large-note-before.json)
- [Previous indexing samples](artifacts/large-note-indexed.json)
- [Final samples](artifacts/large-note-after.json)

## Native macOS benchmark

This stage measures the packaged Tauri/Rust app with its real WKWebView and SQLite backend, including process startup and native save acknowledgement.

### Fixture and isolation

`Revision Notes Benchmark.app` uses `com.shihao.revisionnotes.benchmark`, so Tauri selects a separate Application Support directory. The benchmark feature refuses to open the regular application's data path. Only the isolated database is reset between runs. The regular database was read only for before/after fingerprints of every note and attachment row.

### Procedure

Baseline behavior is commit `92107e1`, with the same isolated identifier and timing hooks added. The optimized native stage, committed as `196fbbe`, adds binary native transfers, asynchronous commands, and the owned-document/section-only storage update. Both builds use release optimization, local signing, English, 100% zoom, native Retina DPR 2, and a 1275 × 840 frontend viewport. The reminder clock is fixed at 2026-10-14 12:00 Asia/Singapore; elapsed timers remain real.

For each build, one launch is an excluded warm-up, followed by three measured launches. Each run reseeds the same isolated fixture while the app is closed, launches the actual app through Computer Use, clicks the note body, moves to its start with ⌘↑, types one `X`, waits for the save, and quits through ⌘Q. No compilation or browser regression suite ran during the timed runs. These are repeated launches with warm OS caches, not reboot/cold-disk tests.

Startup runs from kernel-reported process birth, including dyld/pre-main work, to the large editor, 333 overdue section outlines, ready fonts, and two animation-frame checkpoints. Saving runs from the editor's `beforeinput` event to acknowledgement of the completed SQLite update. The native round-trip includes frontend encoding, transport, Rust decoding, validation and storage. Backend timing includes the previous-section query, validation, serialization and SQL update, but excludes IPC parsing.

### Results

Milliseconds, median of three measured runs; lower is better.

| Operation | Before median (range) | After median (range) | Change |
|---|---:|---:|---:|
| Process birth → editor/outlines ready | 669.1 (666.2–719.0) | 682.8 (662.2–729.9) | +2%, no demonstrated startup improvement |
| One character → SQLite save acknowledged | 375 (373–379) | 289 (285–293) | −23% |
| Native save round-trip | 279 (278–286) | 194 (191–196) | −30% |
| Backend validation/serialization/update | 52.6 (52.3–54.2) | 33.4 (32.9–33.5) | −36% |
| Read and parse previous section metadata | 18.2 (17.8–18.5) | 7.5 (7.4–7.5) | −59% |
| Copy document / protect section dates | 8.9 (8.5–9.5) | 0.20 (0.19–0.23) | −98%; full copy removed |

The first baseline warm-up took 2.55 seconds and the optimized warm-up 0.82 seconds. Fresh-binary loading/OS caches differ, so these isolated first-launch observations are excluded and are not evidence of a cold-start speedup. Three samples are too few to claim reliable tail percentiles. `list_notes.rustMs` is not comparable independently: the optimized hook includes explicit binary JSON encoding, while the baseline hook measures the database list before Tauri encodes its result.

Raw samples also include `inputToPaintMs`: it observes two frames **after the save acknowledgement**, without delaying the save queue. It is not the first visible response to typing. Its medians were 405 → 374 ms and it is deliberately not used as an input responsiveness claim.

### Changes and remaining costs

- Listing notes sends a UTF-8 binary response rather than a large parsed object through WKWebView's callback evaluation. Note updates send JSON bytes as a raw native request.
- Listing, parsing and updating run as asynchronous native commands rather than synchronously on the window thread.
- SQLite extracts only previous revision-section metadata. Rust validates the owned incoming document directly, avoiding a second full-document clone. The database format stays unchanged; fixed completion/creation dates, duplicate checks, trash checks and atomic updates remain intact.
- Reading attachments returns their original bytes instead of serializing every byte as a JSON number. Existing lazy-loading rules remain in effect.
- A regression run exposed a drawing-to-text focus race: delayed editor focus could restore the old selection during the next text edit. The mounted editor now focuses immediately from that button's click handler. The regression checks explicitly retain the title and update only the requested paragraph.

Saving still creates and serializes a complete note snapshot. SQLite's JSON extraction still scans its text document; it reduces Rust allocation/decoding, not the SQL scan to constant time. Large-note frontend snapshots and ProseMirror document metadata updates remain material costs. These results do not establish 60 fps for all gestures or unlimited note sizes. Incremental storage would require a separate persistence/editor design change.

### Native functional checks and data preservation

After timing, the isolated native app opened markup and migrated the inline ink into the note body, retaining 4,000 strokes. Creating a rectangle saved 4,001; Backspace saved 4,000; ⌘Z restored 4,001; ⌘Y returned to 4,000. Closing/reopening retained the typed edit and ink. English → Chinese → English switched native interface labels and kept the overdue count at 333. Read-only checks confirmed all 500 section records (including completion dates and review states), all 4,000 original stroke IDs, and all 62 original attachment blobs remained intact. SQLite integrity checks passed. This native pass does not claim a new timed freehand/media-playback benchmark; those interactions also have the separate frontend regression coverage.

Final validation: 227 Chromium/WebKit regression checks passed, with one existing WebKit timezone-emulation skip; eight Rust storage tests and four Swift native-menu tests passed. TypeScript, the 516-message i18n audit, Rust formatting and Clippy with warnings denied (including the benchmark feature) passed. The normal-build browser rejection check passed for both engines and both languages.

The signed 13.62 MiB `dist/Revision Notes.app` reopened successfully with the original Chinese interface and medical notes. Full row fingerprints of **all 11 original notes and all four attachments** matched before and after that production reopen. The historical candidate binary remained unchanged. The running release process/descendants had **no listening TCP sockets**, and the prior ports 1420, 1430, 1431 and 1432 rejected connections after test servers stopped. Normal frontend assets and the release binary contained no benchmark timing hooks/commands.

### Desktop-only operation

Normal development and release embed frontend assets; neither starts Vite or another HTTP/WebSocket server. Normal compiled assets refuse browser startup, and browser IndexedDB access is guarded independently. The explicit browser regression fixture enables its own isolated test flag and temporary loopback server; it cannot reach native SQLite. Tauri's `tauri://localhost` / `ipc.localhost` aliases are native protocols, not network listeners.

The normal-build negative check serves its assets temporarily to disposable Chromium and WebKit contexts, verifies the desktop-only notice in both languages, and asserts no editor, revision panel or IndexedDB database appears. Its listener closes in `finally`. This prevents ordinary browser use; it is not a security claim against someone modifying source or controlling the local machine.

### Reproduction

```sh
# Quit the isolated benchmark app before each reset.
node scripts/prepare-native-benchmark.mjs after 0
npm run benchmark:native:build
# Open dist/Revision Notes Benchmark.app, perform the UI case, and quit it.
# Repeat with run numbers 1, 2 and 3, without rebuilding between runs.
node scripts/prepare-native-benchmark.mjs after 1
```

Metrics append to `~/Library/Application Support/com.shihao.revisionnotes.benchmark/metrics.jsonl`. Run 0 is the excluded warm-up; use the first startup and first character save for each measured run, excluding later functional checks/reopens. Timing hooks, fixed clock and optional process-birth code are absent from normal builds. `npm run check:desktop-only` verifies a normal build; `npm run build:app` produces the user app.

- [Baseline samples](artifacts/native-performance-before.json)
- [Optimized measured samples](artifacts/native-performance-after.json)
