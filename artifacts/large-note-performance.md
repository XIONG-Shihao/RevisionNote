# Large mixed-note performance

Measured on October 14, 2026 on an Apple M5 Pro (Mac17,8), 64 GiB RAM. All benchmark data was generated in disposable browser contexts; the desktop notes database was never seeded or replaced.

The fixture contains 500 revision sections, 1,501 text blocks, 50 inline drawings with 40 strokes each, 2,000 page-ink strokes, 42 PNG images (800 × 600), and 20 five-second PCM WAV clips. Opening markup projects the 2,000 older inline strokes into the page; one new stroke brings the editing test to 4,001 strokes. The note JSON is 6.59 MB. Encoded assets total 72.50 MB in Chromium and 74.34 MB in WebKit because the engines produce different PNG encodings of the same deterministic pixels.

Production frontend builds were served locally. Each revision/engine had one excluded warm-up and five measured runs, executed sequentially with the same fixture, 1280 × 840 viewport, device scale 1, 100% app zoom, English interface, and Asia/Singapore timezone. Reminder “now” was fixed to 2026-10-14 12:00 while the performance clock remained real.

These are browser frontend measurements, including IndexedDB preview saves. They do not measure native Tauri IPC, SQLite writes, macOS window startup, or total process/GPU memory. Native storage and the rebuilt desktop app are checked separately.

Comparison revisions: `df16469` before the previous indexing changes; `16132c0` after those indexing changes; the final working tree with the additional fixes in this commit.

## WebKit 27.2 (macOS app engine family)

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

## Chromium 156.0.8078.4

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

## Resource work and confirmed fixes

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

## Limits and tradeoffs

The last photo now pays its load/decode cost on approach: WebKit median 35 → 62 ms. Switching to a small note remained roughly unchanged (418 → 412 ms in WebKit). The ten-cursor test waits two animation frames after each move, giving it an approximately 333 ms floor; removing redundant work therefore does not materially change that elapsed time.

Large-note saves still serialize the complete 6.59 MB document. ProseMirror also rebuilds document views when root document metadata changes. These are remaining costs; the measurements do not establish smooth 60 fps for every operation or unlimited note sizes. The final WebKit drawing workload still has a median longest frame gap of 90 ms around editing/saving. Avoiding whole-document snapshots would require a separate storage/editor architecture change.

Drawing totals include automation round trips and twelve pointer moves, so they represent this repeatable workload rather than the latency of an individual pen event. The five-run maximum is reported instead of claiming a statistically robust p95.

## Validation

Final validation: 227 Chromium/WebKit checks passed; one WebKit live-timezone-emulation check was skipped because it requires Chromium CDP. Eight Rust storage tests and four Swift native-menu tests passed. TypeScript/production build, the 515-message i18n audit, Clippy with warnings denied, and the signed macOS bundle verification passed.

Native verification reopened the rebuilt app, checked its saved drawing and five-section reminder panel, switched English/Chinese, restored the original note and Chinese interface, and confirmed an identical hash of all 11 real note records. The historical candidate app binary is unchanged.

Regression checks cover lazy loading, real media playback, offscreen vector recovery, exported PDF images/drawings, language switching without content changes, cursor/metadata work, rendering-cache invalidation, erasers, shapes, undo/redo, date protection and reordered sections.

## Reproduction and raw samples

Build the chosen source revision and serve its production `dist/web` directory. Run builds and benchmarks sequentially. For example:

```sh
npm run build:test-fixture
npx vite preview --host 127.0.0.1 --port 1431 --strictPort
PERF_RUNS=5 PERF_SOURCE_REF=working-tree node scripts/benchmark-large-note.mjs http://127.0.0.1:1431 after
```

The benchmark generates its own note, images and audio in new browser contexts and closes each context afterward. It checks real image decode, five-second audio playback, 4,001 saved strokes, and unchanged first completion dates. Current sources require the explicit test-fixture build above; normal builds only run in the native app. Stop the temporary test server after benchmarking.

- [Pre-indexing samples](large-note-before.json)
- [Previous indexing samples](large-note-indexed.json)
- [Final samples](large-note-after.json)
