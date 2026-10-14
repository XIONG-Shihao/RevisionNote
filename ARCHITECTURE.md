# Architecture

Revision Notes uses a React/TypeScript interface in a Tauri WebView, a Tiptap/ProseMirror document editor, and a Rust-owned SQLite store. macOS-specific integrations are implemented in Swift. For user workflows, see [FEATURES.md](FEATURES.md); build and test instructions are in [DEVELOPMENT.md](DEVELOPMENT.md).

## Application boundaries

| Layer | Responsibility | Main locations |
| --- | --- | --- |
| React interface | Note navigation, search, toolbar, preferences, and lifecycle | `src/App.tsx`, `src/components/` |
| Tiptap/ProseMirror | Rich-text editing, document attributes, and section anchors | `src/components/NoteEditor.tsx`, `src/revisions/` |
| Drawing | Vector model, palette, selection, rendering, and page ink | `src/drawing/` |
| Frontend storage adapter | Native requests and serialized save queue | `src/storage.ts` |
| Rust backend | SQLite, attachment import, exports, and Tauri commands | `src-tauri/src/` |
| Native macOS integration | Photos picker, audio, context menus, and menu localization | `src-tauri/native/` |

Normal development and release builds embed frontend assets. There is no HTTP/WebSocket server or `devUrl`. The frontend checks for Tauri before mounting the app, and browser storage is independently disabled in normal builds. Tauri's native protocol bridge uses aliases such as `tauri://localhost` and `ipc.localhost`; these are not listening web ports. The content security policy restricts connections to the native bridge.

Browser regression fixtures explicitly enable `VITE_BROWSER_TEST=true`. They use separate IndexedDB data and cannot access native SQLite. The native benchmark uses a separate application identifier and compile-time feature. See [test isolation](DEVELOPMENT.md#browser-test-fixture) and [benchmarks](DEVELOPMENT.md#performance-benchmarks).

## Persistence and save lifecycle

Rust owns the native persistence layer. The `notes` table stores the title, searchable plain text, rich-text JSON, creation/edit timestamps, and a nullable deletion timestamp. The `attachments` table stores the owning note ID, filename, MIME type, and original bytes. SQLite uses WAL journaling and foreign-key checks.

Every edit immediately enters a serialized save queue, without debounce. Each note's latest pending snapshot remains queued until its write succeeds. Save failures retain pending data and expose a retry action. Switching notes does not discard pending writes.

Native window close and application quit commit an active drawing gesture, finish an active recording, and flush pending saves before exiting. An unsuccessful save keeps the window/app open so the user can retry. Recording bytes are associated with the original note even when the user switches notes.

Listing notes returns UTF-8 JSON as a binary response. Updates send the note as raw JSON bytes. Listing and saving use asynchronous native commands. Rust validates the owned incoming document without cloning it, and SQLite extracts only the prior section metadata needed to protect saved dates. Updates still serialize and store the complete document snapshot; there is no incremental document persistence protocol.

Attachment reads return binary responses instead of arrays of JSON numbers. Native file/photo import copies the source bytes directly into SQLite. Moving or removing a source file therefore does not break its attachment.

## Document and revision model

Rich text, section metadata, paragraph anchors, and ink are stored in the note's document JSON:

| Field | Meaning |
| --- | --- |
| `content` | Tiptap block and inline nodes |
| `attrs.revisionSections` | Section IDs, names/descriptions, first completion/creation dates, intervals, and review history |
| Block `attrs.revisionIds` | One or more section IDs linked to that block |
| `attrs.pageInk` | Page-wide editable vector ink, dimensions, and legacy drawing references |

Section metadata and block identifiers save atomically with the document. The frontend and Rust store preserve existing `finishedAt` and `createdAt` values by section ID. Renaming, editing, reviewing, or reordering a section cannot move its first completion date. Duplicate section IDs and invalid intervals are rejected. Section/review metadata changes preserve the note's last-edit timestamp and list position. The current schema does not require a destructive migration.

The ProseMirror section extension carries anchors through rewrites, formatting, splits, and joins. It visits changed ranges rather than rescanning every block for every transaction. Empty or removed linked content does not delete the section or schedule. Exact user-facing anchor rules are in [revision sections](FEATURES.md#revision-sections-and-reminders).

Reminder intervals advance by **local calendar days**, preserving the completion time across daylight-saving changes. Urgency compares local calendar dates: the scheduled day is yellow, and subsequent days are red. Any overdue pending interval gives its section overdue priority. Badges count distinct sections, while reminder lists contain individual scheduled reviews. Deleted notes pause reminders; restoring them retains their original dates. State refreshes at midnight, on focus, and after timezone changes.

Revision outlines are visual overlays, not document content. A contiguous run of anchored blocks gets one outline; disconnected runs remain separate. The outline layer resolves marked DOM blocks in one traversal and skips unnecessary measurements for cursor-only transactions.

## Ink and media rendering

The note body has an independent page-wide ink layer. Input coordinates are converted to document coordinates, with horizontal positions measured from the page center. Ink scrolls and zooms with the document without pushing text down. Window resizing does not scale saved ink; text reflow does not move it to follow particular words.

Drawings retain editable vector data. Gesture rendering caches unchanged earlier strokes and paints the active stroke incrementally. Moving, recoloring, undo, zoom, or theme changes invalidate that cache. Drawing undo is separate from text undo and retains up to 75 session steps. Completed edits autosave, and closing markup or switching notes commits an in-progress gesture.

Older inline drawings project into page ink for editing while retaining their original layout space and source data. Viewing alone does not persist a conversion; the next actual ink edit saves the updated layer.

Images, audio, photo backgrounds, and drawing previews use viewport-aware loading/rendering. Offscreen canvases release raster buffers while saved vectors and layout space remain intact. Loaded audio retains its source when scrolling away or switching language. Export loads original assets and renders saved vectors independently of preview buffers.

Brushes are rendered in Canvas rather than PencilKit. Rendering/export limits and tool behavior are described in [drawing and markup](FEATURES.md#drawing-and-markup).

## Localization, layout, and preferences

`src/i18n/zh-CN.json` is the shared Chinese catalog for frontend and native labels, controlled errors, accessible names, menus, and dialog titles. Locale changes translate interface text without rewriting note content, attachment names, drawing labels, or section names. OS/provider-owned menu entries and dialogs can retain their system/provider language.

The note, sidebar, and revision panel use consistent font and spacing rules across locales. Word counts use `Intl.Segmenter`, with unchanged line counts cached separately for Chinese and English. Drawing font identifiers remain stable in saved data. Reminder input normalizes full-width digits and accepts English commas, Chinese commas, and whitespace.

App zoom uses a common typography multiplier. At 100%, note text derives from the CSS system font (`message-box`) and logical pixels; multiplying by Retina density would double-scale it. Text and ink share a zoomed surface, and pointer input is converted back to document coordinates. Native traffic lights retain their OS size.

The macOS titlebar is a full-width, draggable 30-pixel strip above the operations. Sidebar collapse and New note controls use a 40-pixel height; the operation row has 9-pixel vertical padding. Toolbar tools remain centered over the workspace when the revision panel opens. Sidebar resizing keeps a preferred width within 240–440 logical pixels, subject to leaving at least 470 pixels for the workspace. Themes, dark mode, locale, zoom, and sidebar width persist independently of note content. Theme changes affect ink previews without rewriting saved ink colors or original images.

## Data storage and backups

On macOS, the database is located at:

```text
~/Library/Application Support/com.shihao.revisionnotes/notes.sqlite
```

Other platforms use Tauri's platform-specific application data directory. The bundle name and identifier remain stable so existing installation/data paths continue to work.

Opening an attachment creates a disposable copy in the application's cache directory. Editing that copy does not update the stored attachment. Notes in Recently Deleted retain their document, ink, attachments, and section dates indefinitely; permanent deletion is not implemented.

The app has no account system, cloud sync, or network service. Individual notes export to Markdown, DOCX, or PDF, and drawings export to PNG. Whole-database backup and encryption are not implemented. Use normal device backups. **Quit the app before manually copying its database** so SQLite can finish its writes.

## Further reading

- [Development and verification](DEVELOPMENT.md)
- [Frontend performance measurements](PERFORMANCE.md#frontend-benchmark)
- [Actual macOS performance measurements](PERFORMANCE.md#native-macos-benchmark)
- [Tauri](https://v2.tauri.app/) and [Tiptap](https://tiptap.dev/docs/editor/introduction)
