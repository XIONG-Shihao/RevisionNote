# Performance

Current performance profile of Revision Notes, using the latest recorded measurements dated **October 14, 2026**. The test machine is an Apple M5 Pro (Mac17,8) with 64 GiB RAM running macOS 27.

The [native macOS measurements](#native-macos-benchmark) cover desktop startup and SQLite saving. The [frontend measurements](#frontend-benchmark) cover rendering and interactions in an isolated browser fixture. Each table identifies its own scope and test conditions.

| Measurement scope | Recorded source build | Measured runs |
| --- | --- | ---: |
| Native app and SQLite | `196fbbe` | 3 |
| Browser frontend fixture | `92107e1` | 5 per engine |

The tables summarize the latest available sample sets for the listed builds. Native figures measure the packaged app's startup and saving; browser figures measure rendering and IndexedDB interactions in the frontend fixture.

## Workload and isolation

The shared `scripts/benchmark-fixture.mjs` generates a large note with:

| Content | Quantity |
| --- | ---: |
| Revision sections | 500 |
| Text blocks | 1,501 |
| Inline drawings | 50, each with 40 strokes |
| Page-ink strokes | 2,000 |
| Total unique strokes | 4,000 |
| PNG images | 42, each 800 × 600 |
| Audio clips | 20, each five-second mono 16 kHz PCM WAV |
| Initial note JSON | 6.59 MB |

Opening markup projects inline ink into the page layer. Adding one stroke or object gives the editing workload 4,001 strokes. Encoded media totals 72.50 MB in Chromium, 74.34 MB in WebKit, and 72,399,870 bytes in the native fixture. The deterministic image pixels are the same; PNG encodings differ.

Browser tests use disposable contexts. The native benchmark uses `com.shihao.revisionnotes.benchmark`, a separate application data folder, and a guard against opening the regular app's data path. Personal notes are excluded from the benchmark fixture.

## Native macOS benchmark

### Results

Milliseconds, median and observed range across three measured runs.

| Operation | Median | Observed range |
| --- | ---: | ---: |
| Process birth → editor and revision outlines ready | 682.8 | 662.2–729.9 |
| One character → SQLite save acknowledged | 289 | 285–293 |
| Native save round-trip | 194 | 191–196 |
| Backend validation, serialization, and update | 33.4 | 32.9–33.5 |
| Read and parse saved section metadata | 7.5 | 7.4–7.5 |
| Protect fixed section dates | 0.20 | 0.19–0.23 |
| Serialize document content | 13.0 | 12.8–13.2 |

For this fixture, repeated-launch readiness is about **0.68 seconds**, and a single-character edit reaches SQLite save acknowledgement in about **0.29 seconds**. These figures describe warm-cache launches and complete save acknowledgement.

### Procedure

The benchmark uses a locally signed release build, English, 100% app zoom, native Retina DPR 2, and a 1275 × 840 frontend viewport. Its reminder clock is fixed to 2026-10-14 12:00 Asia/Singapore; elapsed timers remain real.

One warm-up launch is excluded, followed by three measured launches. Each run starts with the same isolated fixture while the app is closed. The UI case opens the app, clicks the note body, moves to its start with ⌘↑, types one `X`, waits for saving, and quits through ⌘Q. Builds and other test suites are excluded from the timed workload.

Startup spans kernel-reported process birth, including dyld/pre-main work, to the editor, 333 overdue outlines, ready fonts, and two animation-frame checkpoints. Save timing spans the editor's `beforeinput` event to acknowledgement of the completed SQLite update. The native round-trip includes frontend encoding, transport, Rust decoding, validation, and storage. Backend timing covers the section query, validation, serialization, and SQL update; it excludes IPC parsing.

The saved canonical content is 6,168,594 bytes. The fixture's initial JSON size also includes its original document representation and note fields.

Cold-start performance and reliable tail percentiles are unmeasured. The raw `inputToPaintMs` checkpoint observes two frames after save acknowledgement; it is not a first-visible-response metric. Backend `list_notes.rustMs` includes the database read and binary JSON encoding.

## Frontend benchmark

### Results

Milliseconds from the latest recorded browser fixture samples. WebKit version is 27.2; Chromium version is 156.0.8078.4. Maximum means the largest of five measured samples.

| Operation | WebKit median | WebKit maximum | Chromium median | Chromium maximum |
| --- | ---: | ---: | ---: | ---: |
| Open editor and revision outlines | 411.0 | 426.0 | 340.3 | 341.3 |
| Open 500-section panel | 103.0 | 112.0 | 44.3 | 47.2 |
| Insert one character and save to IndexedDB | 224.0 | 227.0 | 113.3 | 114.9 |
| Switch English → Chinese | 222.0 | 225.0 | 57.1 | 60.4 |
| Open markup and project inline ink | 36.0 | 38.0 | 20.4 | 30.8 |
| Draw and save a 12-move stroke | 221.0 | 222.0 | 392.2 | 405.2 |
| Select all 4,001 strokes, move, and save | 224.0 | 234.0 | 174.3 | 183.3 |
| Approach the last photo and decode | 62.0 | 68.0 | 40.7 | 42.0 |
| Loaded audio: playback start acknowledgement | 8.0 | 12.0 | 0.2 | 0.3 |
| Switch to the small note | 412.0 | 419.0 | 56.8 | 57.3 |
| Move cursor 10 times, waiting two frames each | 361.0 | 361.0 | 353.3 | 357.3 |
| Longest frame gap during drawing, including save | 90.0 | 94.0 | 50.0 | 50.0 |

### Measurement scope

The fixture uses a 1280 × 840 viewport, device scale 1, 100% app zoom, English, and Asia/Singapore timezone. Each engine has one excluded warm-up and five measured runs. Reminder time is fixed to 2026-10-14 12:00 while elapsed timers remain real. Saves in this fixture use IndexedDB.

Drawing totals include automation round trips and twelve pointer moves. Audio timing covers the playback-start acknowledgement of an already loaded five-second clip; it excludes loading and device-output latency. The ten-cursor operation explicitly waits two animation frames per move, giving it an approximately 333 ms timing floor. Five-run maxima are observed samples, not statistically robust p95 estimates.

### Resource use

These counters are medians across the five measured browser fixture runs; native Retina rendering has different raster dimensions.

| Resource metric | Recorded value |
| --- | ---: |
| Attachment blobs loaded at note opening | 2 |
| WebKit encoded blob bytes loaded at opening | 1.85 MB |
| Initial backing pixels in DOM canvases | 0.764 million |
| WebKit paragraph rectangle reads during 10 cursor moves | 0 |
| WebKit canvas clears across the complete workload | 36 |

Canvas pixels and loaded blob bytes measure raster area and asset data, not total process/GPU memory. Gesture caches, ink layers, and browser internals can allocate additional memory.

## Current implementation

- Notes and attachment reads use binary native responses. Note updates send UTF-8 JSON bytes through the native bridge.
- Listing and saving run as asynchronous native commands. Rust validates the owned incoming document, and SQLite extracts the saved section metadata required to protect fixed dates.
- Images, audio, and photo backgrounds load near the viewport. Loaded audio retains its source while scrolling or switching language.
- Drawing gestures cache unchanged strokes and paint the active stroke incrementally. Movement, color, undo, zoom, and theme changes invalidate the cache. Offscreen drawing previews release raster buffers while preserving vector data and layout space.
- Revision outlines resolve marked DOM blocks in one traversal. Section-anchor propagation visits changed ranges; metadata and cursor-only transactions avoid unnecessary anchor/outline work.
- Word counts cache unchanged lines separately for Chinese and English. Section-date protection uses a section-ID index.
- PDF export loads original assets and renders saved vectors independently of preview buffers. The drawing-to-text button focuses the mounted editor immediately.
- Normal development and release use embedded assets with no listening HTTP/WebSocket server. Browser access requires an explicit isolated test fixture; ordinary builds show the desktop-only notice and do not open browser storage. Tauri protocol aliases are local bridge names, not network listeners.

## Remaining bottlenecks and coverage limits

- Each save creates, transfers, and serializes a complete note snapshot. SQLite JSON extraction scans the stored document; it is not constant-time access. Frontend snapshots, native transfer/parsing, serialization, and SQL writes remain part of the save cost.
- Root document metadata updates can cause ProseMirror to rebuild document views.
- Photos pay their load/decode cost on approaching the viewport. The last-photo operation takes 62 ms median in the recorded WebKit fixture.
- The recorded WebKit drawing workload has a 90 ms median longest frame gap and a 94 ms observed maximum. Sustained 60 fps is not established for all gestures.
- Total process/GPU memory, reboot/cold-disk startup, reliable tail percentiles, and unlimited note-size scaling are unmeasured.
- Native timed coverage is startup and text saving. Timed freehand drawing and media playback use the browser fixture; native functional checks cover ink operations and attachment preservation.

## Verification status

The latest recorded verification results are:

| Check | Result |
| --- | --- |
| Chromium/WebKit regression suite | 227 passed; one WebKit timezone-emulation check skipped |
| Rust storage tests | 8 passed |
| Swift native-menu tests | 4 passed |
| TypeScript and release build | Passed |
| Chinese catalog audit | 516 messages; passed |
| Rust formatting and Clippy with warnings denied | Passed, including the benchmark feature |
| Normal-build browser rejection | Passed in both engines and both languages |
| Signed macOS bundle | Verified |

Native functional coverage includes page-wide ink with 4,000 strokes, rectangle insertion/deletion, ⌘Z/⌘Y, and persistence across quit/reopen. The 500 section records retain their completion dates and review states; all 62 original attachment blobs retain their bytes. English/Chinese switching preserves note content and the fixture's 333 overdue-section count. SQLite integrity checks pass.

Data-preservation checks cover all 11 personal note records and four personal attachments using full-row fingerprints. Desktop-only verification covers a running release app with no listening TCP sockets and closed fixture ports after test shutdown. Benchmark timing hooks and the fixed test clock are absent from normal assets and the release binary.

Browser regression coverage also includes image decode, real audio playback, offscreen vector recovery, exported PDF images/drawings, language/layout consistency, erasers, shapes, undo/redo, immutable dates, overlapping sections, and reordered sections.

## Reproduction and evidence

Use the [development benchmark instructions](DEVELOPMENT.md#performance-benchmarks) to prepare the fixture and run measurements. Run builds and benchmarks sequentially, quit the native benchmark app before resetting its fixture, and stop temporary browser fixture servers when finished.

Native metrics append to `~/Library/Application Support/com.shihao.revisionnotes.benchmark/metrics.jsonl`. Exclude run 0, and use the first startup and first character save of each measured run. Functional checks and additional reopens do not belong in the timing sample set.

- [Native measured samples](artifacts/native-performance-after.json)
- [Frontend measured samples](artifacts/large-note-after.json)
