# Actual macOS large-note performance

Measured October 14, 2026 on an Apple M5 Pro (Mac17,8), 64 GiB RAM, macOS 27. These measurements use the packaged Tauri/Rust app and its real WKWebView/SQLite backend, not a web preview or a mocked native bridge.

## Fixture and isolation

The shared `scripts/benchmark-fixture.mjs` contains the same workload as the previous frontend benchmark: 500 revision sections, 1,501 text blocks, 50 inline drawings with 40 strokes each, 2,000 page-ink strokes, 42 deterministic 800 × 600 PNG images, and 20 five-second mono 16 kHz PCM WAV clips. That is 4,000 unique strokes and 6.59 MB of initial note JSON. Native fixtures contain 72,399,870 encoded media bytes; PNG encodings differ from browser-produced PNGs but use identical generated pixels.

`Revision Notes Benchmark.app` uses `com.shihao.revisionnotes.benchmark`, so Tauri selects a separate Application Support directory. The benchmark feature refuses to open the regular application's data path. Only the isolated database is reset between runs. The regular database was read only for before/after fingerprints of every note and attachment row.

## Procedure

Baseline behavior is commit `92107e1`, with the same isolated identifier and timing hooks added. The optimized build adds binary native transfers, asynchronous commands, and the owned-document/section-only storage update. Both builds use release optimization, local signing, English, 100% zoom, native Retina DPR 2, and a 1275 × 840 frontend viewport. The reminder clock is fixed at 2026-10-14 12:00 Asia/Singapore; elapsed timers remain real.

For each build, one launch is an excluded warm-up, followed by three measured launches. Each run reseeds the same isolated fixture while the app is closed, launches the actual app through Computer Use, clicks the note body, moves to its start with ⌘↑, types one `X`, waits for the save, and quits through ⌘Q. No compilation or browser regression suite ran during the timed runs. These are repeated launches with warm OS caches, not reboot/cold-disk tests.

Startup runs from kernel-reported process birth, including dyld/pre-main work, to the large editor, 333 overdue section outlines, ready fonts, and two animation-frame checkpoints. Saving runs from the editor's `beforeinput` event to acknowledgement of the completed SQLite update. The native round-trip includes frontend encoding, transport, Rust decoding, validation and storage. Backend timing includes the previous-section query, validation, serialization and SQL update, but excludes IPC parsing.

## Results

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

## Changes and remaining costs

- Listing notes sends a UTF-8 binary response rather than a large parsed object through WKWebView's callback evaluation. Note updates send JSON bytes as a raw native request.
- Listing, parsing and updating run as asynchronous native commands rather than synchronously on the window thread.
- SQLite extracts only previous revision-section metadata. Rust validates the owned incoming document directly, avoiding a second full-document clone. The database format stays unchanged; fixed completion/creation dates, duplicate checks, trash checks and atomic updates remain intact.
- Reading attachments returns their original bytes instead of serializing every byte as a JSON number. Existing lazy-loading rules remain in effect.
- A regression run exposed a drawing-to-text focus race: delayed editor focus could restore the old selection during the next text edit. The mounted editor now focuses immediately from that button's click handler. The regression checks explicitly retain the title and update only the requested paragraph.

Saving still creates and serializes a complete note snapshot. SQLite's JSON extraction still scans its text document; it reduces Rust allocation/decoding, not the SQL scan to constant time. Large-note frontend snapshots and ProseMirror document metadata updates remain material costs. These results do not establish 60 fps for all gestures or unlimited note sizes. Incremental storage would require a separate persistence/editor design change.

## Native functional checks and data preservation

After timing, the isolated native app opened markup and migrated the inline ink into the note body, retaining 4,000 strokes. Creating a rectangle saved 4,001; Backspace saved 4,000; ⌘Z restored 4,001; ⌘Y returned to 4,000. Closing/reopening retained the typed edit and ink. English → Chinese → English switched native interface labels and kept the overdue count at 333. Read-only checks confirmed all 500 section records (including completion dates and review states), all 4,000 original stroke IDs, and all 62 original attachment blobs remained intact. SQLite integrity checks passed. This native pass does not claim a new timed freehand/media-playback benchmark; those interactions also have the separate frontend regression coverage.

Final validation: 227 Chromium/WebKit regression checks passed, with one existing WebKit timezone-emulation skip; eight Rust storage tests and four Swift native-menu tests passed. TypeScript, the 516-message i18n audit, Rust formatting and Clippy with warnings denied (including the benchmark feature) passed. The normal-build browser rejection check passed for both engines and both languages.

The signed 13.62 MiB `dist/Revision Notes.app` reopened successfully with the original Chinese interface and medical notes. Full row fingerprints of **all 11 original notes and all four attachments** matched before and after that production reopen. The historical candidate binary remained unchanged. The running release process/descendants had **no listening TCP sockets**, and the prior ports 1420, 1430, 1431 and 1432 rejected connections after test servers stopped. Normal frontend assets and the release binary contained no benchmark timing hooks/commands.

## Desktop-only operation

Normal development and release embed frontend assets; neither starts Vite or another HTTP/WebSocket server. Normal compiled assets refuse browser startup, and browser IndexedDB access is guarded independently. The explicit browser regression fixture enables its own isolated test flag and temporary loopback server; it cannot reach native SQLite. Tauri's `tauri://localhost` / `ipc.localhost` aliases are native protocols, not network listeners.

The normal-build negative check serves its assets temporarily to disposable Chromium and WebKit contexts, verifies the desktop-only notice in both languages, and asserts no editor, revision panel or IndexedDB database appears. Its listener closes in `finally`. This prevents ordinary browser use; it is not a security claim against someone modifying source or controlling the local machine.

## Reproduction

```sh
# Quit the isolated benchmark app before each reset.
node scripts/prepare-native-benchmark.mjs after 0
npm run benchmark:native:build
# Open dist/Revision Notes Benchmark.app, perform the UI case, and quit it.
# Repeat with run numbers 1, 2 and 3, without rebuilding between runs.
node scripts/prepare-native-benchmark.mjs after 1
```

Metrics append to `~/Library/Application Support/com.shihao.revisionnotes.benchmark/metrics.jsonl`. Run 0 is the excluded warm-up; use the first startup and first character save for each measured run, excluding later functional checks/reopens. Timing hooks, fixed clock and optional process-birth code are absent from normal builds. `npm run check:desktop-only` verifies a normal build; `npm run build:app` produces the user app.

- [Baseline samples](native-performance-before.json)
- [Optimized measured samples](native-performance-after.json)
