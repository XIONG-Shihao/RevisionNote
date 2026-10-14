# Revision Notes

A local notes app built with **Tauri 2 + Rust**, with a React/TypeScript interface and a Tiptap rich-text editor. The layout follows the supplied Apple Notes reference: a chronological note list on the left, a note body on the right, and a compact toolbar above it.

## Run

Requires Node.js 22.12+ and a current stable Rust toolchain. On macOS, install Xcode Command Line Tools. Other platforms require their [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
npm install
npm run tauri dev
```

To build the native app:

```sh
npm run build:app
```

The macOS app is produced at `dist/Revision Notes.app`. Frontend assets use `dist/web/`, so rebuilding them preserves packaged apps. The build wrapper moves the completed `.app` into `dist/` and removes this project’s old release/debug bundles.

Use `npm run clean:cache` to clear this project's Rust, Swift, and frontend build caches. It preserves packaged apps in `dist/`, installed dependencies, Git history, and saved notes. The next native build recompiles its dependencies.

`npm run build:candidate` rebuilds `dist/candidate app.app` from the Git tag `candidate-2026-10-13-2252`, recovered from the turn completed on October 13, 2026 at 22:52:47 (Asia/Singapore). This historical app keeps that version’s layout and behavior; only its packaging name changes. `dist/candidate-source.json` records the source commit. The current bundle configuration targets macOS `.app`; Windows and Linux packaging needs platform-specific bundle targets and testing.

`npm run dev` starts the native desktop app with embedded frontend assets. Neither development nor release starts a web server. Changes require restarting the development app. The release frontend refuses to start in an ordinary browser, and browser storage is disabled in normal builds. Native commands use Tauri's in-process protocol; `tauri://localhost` (and the cross-platform `ipc.localhost` protocol alias) is not a listening web port.

Browser regression tests explicitly enable `VITE_BROWSER_TEST=true` through `npm run test:serve` / `npm run build:test-fixture`. This test-only mode uses disposable browser IndexedDB, cannot access native SQLite, and binds its temporary server to loopback. It is never enabled by `npm run dev` or `npm run build:app`. `npm run check:desktop-only` tests a normal frontend build in ordinary browsers and verifies that no editor or browser database opens.

## Language / 语言

The interface defaults to **Simplified Chinese**. The language button above Revision reminders shows **EN** in Chinese mode and **中** in English mode. Click it to switch languages. The choice is saved on this device and applies immediately without reopening the note. Existing note titles, text, attachment filenames, drawing labels, and revision section names/descriptions remain user content and are never translated or rewritten.

The shared catalog in `src/i18n/zh-CN.json` covers note navigation, formatting, table commands, attachments, the full markup palette and text/color inspectors, revision sections and reminders, controlled errors, accessible labels, and native menu/dialog titles. Dates use the selected language. Word counts use `Intl.Segmenter` for both Chinese and English. The drawing font list includes 苹方, 宋体, and 黑体 on systems that provide those fonts; font identifiers remain stable in saved drawings. Reminder intervals accept English commas, Chinese commas, whitespace, and full-width digits, including mixed input such as `１，３ ７,１５ ３０`.

Native app menus and dialog titles follow the chosen language. Common native context-menu commands and their submenus follow the app’s English/Chinese choice, including dynamic Look Up/Translate labels without changing the selected text. Service-provider entries, spelling suggestions, OS-owned dialogs/panels, and operating-system error details retain their system/provider language. The app bundle and identifier remain **Revision Notes** to preserve existing installation/data paths.

Run `npm run check:i18n` to check catalog coverage, interpolation placeholders, hard-coded accessibility labels, date formatting, and shared native strings. The Chinese browser suite opens formatting, table, drawing, shape, color and text menus and checks their visible/accessibility text for unintended English. It also verifies language persistence, unchanged note JSON and completion dates, Chinese interval input, PNG filenames, attachment NodeViews, and save-error recovery.

## Included

- Notes sorted by last edit, grouped into Today, Yesterday, recent days, and months.
- New notes with an editable title as the first line; automatic title and preview extraction.
- Every edit immediately enters a serialized save queue, with no debounce or success-status label. Save failures remain visible with a retry action. Pending edits save before closing the native window or quitting the app.
- Search across note titles, text, and inline attachment names.
- Title, heading, subheading, body, monostyled text, bulleted/dashed/numbered lists, and block quotes.
- Bold, italic, underline, strikethrough, and highlights in five colors.
- Select text and right-click **Insert link** to attach a web, email, or telephone address. On macOS, links are appended to the existing system context menu; Cut/Copy/Paste, Look Up, Translate, spelling suggestions, substitutions, fonts, speech and Services remain available. Right-click an existing link to edit or open it. **Remove link** is at the far left of the Edit link dialog footer, beside Cancel and Save link; it removes the hyperlink while retaining its text and supports undo. The browser preview includes undo/redo, cut/copy/paste and select-all alongside the link commands. **⌘K / Ctrl+K** opens the link menu at the current selection. At a caret, the dialog can insert new display text. Link changes save automatically and support undo/redo.
- Checklists with nested items and persistent checked states.
- Editable, resizable tables; add/remove rows and columns, toggle the header row, or delete the table. Tab moves between cells.
- File attachments and inline images via the attachment button, drag-and-drop, or paste. The native attachment button uses Tauri's dialog API and imports the chosen files directly in Rust. Maximum size: 20 MB per file. Native file cards open a copy in the default application; the browser preview downloads the file.
- The attachment menu offers **Choose Photo or Video**, **Record Audio**, and **Attach File**. On macOS 13+, media selection uses the Photos library picker. Recording uses the native microphone; a compact control card stays at the bottom of the note body while its text remains editable, without shifting text or page-positioned ink. Stop to preview the recording, then add it; closing the card, switching notes, exporting, or quitting finishes and saves an active recording to its original note. Closing while microphone permission is pending cancels the pending recording. Recordings share the 20 MB attachment limit.
- A standalone share button exports Markdown (with sibling assets), DOCX, or PDF. The WeChat option prepares a PDF and opens a compose flow or copies the file for pasting into a chat; the user selects the recipient and sends it.
- Recently Deleted with restoration. Deleted notes are retained indefinitely; permanent deletion is not implemented.
- Collapsible sidebar, word count, and a first-run welcome note.

The markup palette follows the supplied **Apple Notes for Mac** screenshots. Signature and overflow menus are omitted.

## Revision sections and reminders

Select text in the note and click **Revision sections** (the bell in the toolbar). Choose **Create section**, give it a name and optional description, and set its **First completed** date. It defaults to now and can be changed before creation. New sections default to `1, 3, 7, 15, 30` days; you can change these intervals. Completion dates use `YYYY-MM-DD` with separate 24-hour and minute controls. The selection includes the whole paragraphs it touches, including headings, code blocks, and paragraphs in lists or tables. Inline attachments can also be included. The page-wide ink layer is independent of these paragraph sections.

Every section has its own permanent first completion date. If you finish five paragraphs on October 1 and create a section with `3, 7`, its reviews are October 4 and October 8 at the completion time. A second section finished October 3 has reviews on October 6 and October 10. Editing either section later does not move those dates. Intervals are elapsed days of 24 hours, and dates are displayed in the device's local timezone.

Click a section's name to highlight and locate its linked paragraphs, view the schedule, edit its name/description/intervals, or check a review off. Completing a review does not move the remaining dates. You can uncheck a review to make it pending again. Section and review management do not change the note's last edit time or its position in the note list.

Paragraph links survive rewriting, formatting, splits, and joins. Splitting within a paragraph keeps both parts in the section. Pressing Return at the end of an ordinary top-level section paragraph starts an unassigned paragraph so later writing can become a separate section. Joining paragraphs from different sections preserves both links. A paragraph can belong to multiple sections when explicitly selected again. Pasted paragraphs outside a linked paragraph start without section links. Inserting paragraphs inside linked content can extend that section; selecting content for a new section is a deliberate action. In lists, normal list editing may extend the existing section—select later material as a separate section when it should have its own schedule.

If all linked content is deleted or becomes empty, the section stays with **Content removed**, and its reminders remain until you delete the section. Deleting a section removes its reminder schedule and paragraph links; the note's content stays intact. Notes in Recently Deleted pause their reminders. Restoring a note restores its pending reviews with the original dates.

The toolbar bell shows only sections in the current note. Section cards show their name, completion date, optional description, and schedule without duplicating the linked note text. Section names are yellow for today and red for overdue, with red taking priority until past reviews are completed. **Revision reminders** in the sidebar shows two filters across all active notes: **Overdue** lists only overdue reviews, and **All scheduled** includes today and upcoming reviews as well. Click a section name to jump to its first nonempty content, including repeated clicks and zoomed notes. The separate chevron expands or collapses its details. Choose a reminder item to open its note and jump to the section while keeping the global reminder list open, or **Mark reviewed** to complete that one review. Reminder status follows local calendar days: the entire scheduled day is yellow, and the next day onward is red. One dashed outline surrounds each contiguous run of a section's content, including its headings, list items, quotes and tables. Disconnected anchors get separate outlines without including unrelated paragraphs. These overlays do not alter note content or text layout and scale with note zoom.

The note card shows a yellow dot when it has sections due today, or a red dot if any section is overdue. The note's bell shows **yellow today | red overdue** section counts. The sidebar's Revision reminders badge shows the total number of distinct sections due today or overdue across active notes. Multiple pending intervals in one section count once; any overdue interval takes priority. **Complete section review** completes all of that section's current/past reviews, preserves future intervals and original dates, and removes its outlines. Individual reminder checkboxes and **Mark reviewed** still complete just that scheduled review. Counts refresh at local midnight and when the app regains focus. Missed reviews remain due when you reopen the app. This version provides in-app reminders; it does not deliver operating-system notifications while the application is closed.

Section metadata and paragraph identifiers are saved atomically inside the note's rich-text JSON. Both the Rust/SQLite store and browser preview protect already-saved first completion dates from being overwritten by later edits. There is no destructive database migration.

Reminder intervals advance by local calendar days, preserving the completion time across daylight-saving changes. The global schedule refreshes when the system timezone changes and the app regains focus.

## Attachments and sharing

The paperclip opens **Choose Photo or Video**, **Record Audio**, and **Attach File**. On macOS 13+, the media option opens the system Photos library picker. The file option opens the native file picker. Browser previews use a filtered file chooser. Audio recording uses the native macOS audio interface in the desktop app (browser MediaRecorder in previews), requests microphone permission only when Start recording is pressed, supports stopping, listening back, and recording again, and stores the result as an ordinary audio attachment. Closing the recorder releases the microphone. Photos, videos, and audio remain local attachments; the 20 MB attachment limit also applies to imported media and recordings.

The standalone share button beside the six-tool group offers Markdown, DOCX, PDF, and **Send PDF to WeChat**. Markdown keeps linked attachments and rendered drawings in a sibling note-title `.assets` folder (browser previews download a ZIP when assets are present). DOCX preserves editable text, basic formatting, checklists, tables, links, and images; page-wide markup is appended as drawing images. macOS PDF export uses WebKit's paginated print rendering, preserving selectable Chinese text and the displayed placement of page-wide ink without app controls or revision outlines. Browser PDF previews use image-based pages. Audio/video attachments appear as file labels in DOCX/PDF; the Markdown export includes their original bytes.

The WeChat action prepares a PDF and opens the installed WeChat share service when available. Otherwise, it copies the PDF file to the macOS clipboard and opens WeChat: choose a chat, press ⌘V, then send. The app never chooses a recipient or sends automatically. Recording and export do not change section completion dates or note edit times.

## Drawing and markup

Click **Markup** in the note toolbar to show or hide the floating palette. The note body, top toolbar, and note list stay in place. Opening the palette does not insert content or change the note's edit time. With an ink tool active, draw anywhere in the body: over the title, across paragraphs, in either margin, or below the text. Ink is a separate layer stored on the document, so adding a mark never pushes text down. **Write in note** switches to text editing while keeping the palette open; selecting a brush or selection tool switches back to ink. For photos, use **Mark up image** below the attachment; the original photo is preserved beneath the drawing.

The compact floating toolbar contains selection, drawing tools, ink color, shapes, and text. Its brush menu has five wavy width samples and Pen, Monoline, Marker, Pencil, Crayon, Fountain Pen, Reed, Watercolor, and Eraser. The brushes have different pressure, nib, texture, and transparency behavior. Pressure responds to supported pen input; a mouse or trackpad also works.

- **Selection:** click a shape on its outline or inside it to select it, or drag a rectangle around strokes. Drag a selected shape to move it. Delete/Backspace or the selection trash button removes it; drawing undo can restore it. Click Selection again to choose freehand lasso selection. Selected objects can be recolored, duplicated, deleted, or nudged with arrow keys (Shift moves ten pixels).
- **Eraser:** choose Object eraser to remove whole strokes or Pixel eraser to erase only touched ink. Erasure leaves an attached original photo intact.
- **Colors:** use the color strip/grid or Show Colors for a wheel, RGB sliders, brightness, opacity, hex entry, and saved color swatches. Pick from drawing samples a color from the canvas.
- **Shapes:** line, arrow, rectangle, rounded rectangle, ellipse, speech bubble, star, and hexagon. Choosing a shape inserts it immediately, as in Apple Notes for Mac. Drag to move it; drag blue handles to resize. Hold Shift on a corner to preserve proportions, or on a line endpoint to constrain its angle.
- **Text:** clicking the A button adds editable text. The floating color/Aa inspector supplies text colors, bold, italic, underline, strikethrough, size, font family, and alignment.
- **Ruler:** the header button shows a draggable, rotatable ruler for straight strokes. Rotate with its round handle or use the angle controls.
- **Export:** save the ink as a PNG through a native save dialog. The browser preview downloads the PNG. Export uses up to 2× resolution, capped at 16 megapixels and 8192 pixels per side for long notes.

Completed strokes and text edits autosave with the note, including editable vector data. Ink blends into the note without a framed canvas, drawing header, separate page, or Done button. The body grows downward to preserve strokes beyond its initial height. Ink scrolls with the document, and new shapes/text appear in the visible part of the body. Its size stays fixed when resizing the window, with horizontal positions measured from the page center. Ink is positioned on the page; it does not automatically track rewritten or reflowed words. Switching notes or hiding the palette commits the current gesture. Undo/redo stays local to the open drawing session, with up to 75 undo steps, separate from typed-text undo. Deleting and restoring a note preserves its drawings. Native close/quit also commits an in-progress drawing before flushing saves.

Older inline drawings are projected into the page layer when you edit them. Their original space and source data remain intact. Simply viewing them does not save a conversion; the updated layer is saved with the next actual ink edit.

This is an approximation of Apple's tools, not a PencilKit integration. Brush textures are rendered locally in Canvas; automatic handwriting recognition, signatures, native color profiles/HDR, and shape recognition are not included. The text alignment controls are saved, but justification renders like left alignment for the current single-line text labels.

## Sidebar and appearance

Right-click a note in the list and choose **Delete note** to move that specific note to Recently Deleted. Right-click a deleted note to restore it. Shift+F10 opens the same menu from the keyboard. Deletion remains recoverable and keeps formatting, drawings, attachments and revision dates.

Four buttons in one row above Revision reminders switch **EN / 中** (showing only the target language), open **Recently Deleted**, choose a **paper theme** (palette icon), and toggle **moon/sun** dark mode. The toolbar centers its six editing tools over the whole note workspace, with a standalone share button to their right. Opening or closing a revision panel does not move the tools. Word count floats at the bottom right of the note body with a transparent background and stays visible when scrolling. Search remains at the right of the toolbar. Sidebar buttons and New note share a 40-pixel height; the operation row uses two-thirds of the original vertical padding. macOS uses native traffic lights in a compact 30-pixel row above the app operations; that full-width strip is available for window dragging; the sidebar keeps one count badge instead of a duplicate subtitle. The paper-theme chooser offers Default (the original appearance), White paper, Warm paper, Green, Blue, Gray (charcoal paper), and Lavender. Preferences are saved on this device, independently of note content. Every paper uses the same dark palette when dark mode is enabled; turning it off returns to the selected paper. Neutral dark ink becomes light in dark-paper previews for readability, while saved ink colors, attached images, and PNG exports remain unchanged.

Drag the divider between the notes list and note body to resize the sidebar between 240 and 440 logical pixels. Smaller windows constrain the maximum further to leave at least 470 pixels for the workspace. The preferred width is remembered and restored after expanding the window. Double-click the divider to return to the automatic width. A focused divider also supports left/right arrows (10 pixels, or 30 with Shift), Home and End.

## App zoom

Use **⌘+ / ⌘−** (Ctrl+ / Ctrl− on Windows/Linux) to enlarge or shrink typography throughout the app, including the sidebar, toolbar, menus, revision panels and note body in 10% steps from 50% to 250%. **⌘0 / Ctrl0** resets to 100%. The percentage appears briefly only when the zoom level changes, then disappears; it is not shown when opening a note or reopening the app. The preference is saved on this device, applies across notes, and leaves note formatting, edit times, and revision dates unchanged.

The 100% baseline uses the platform's CSS system font (`message-box`) and logical screen pixels. The WebView and OS already account for display resolution/scaling; the app does not multiply text size by Retina pixel density. Text and ink share the same zoomed note surface, while the sidebar and toolbars use the same multiplier for their text; native window controls keep their system size. Ink input is converted back to document coordinates, so strokes and object handles remain usable at every zoom level. As with other text layout changes, paragraph wrapping can change while page-positioned ink remains anchored to the page.

## Shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| New note | ⌘N | Ctrl+N |
| Zoom in / out | ⌘+ / ⌘− | Ctrl+ / Ctrl− |
| Reset zoom | ⌘0 | Ctrl0 |
| Search notes | ⌘F | Ctrl+F |
| Save immediately | ⌘S | Ctrl+S |
| Bold / italic / underline | ⌘B / ⌘I / ⌘U | Ctrl+B / Ctrl+I / Ctrl+U |
| Undo / redo | ⌘Z / ⌘Y (also ⇧⌘Z) | Ctrl+Z / Ctrl+Y (also Ctrl+Shift+Z) |
| Dismiss formatting menu | Escape | Escape |

## Storage

Rust owns the native persistence layer. SQLite stores the rich-text document as JSON, searchable plain text, timestamps, and attachment bytes. Writes use SQLite transactions with WAL journaling. Attachments are copied into the database, so moving or removing the source file does not break a note.

On macOS, the database is in:

```text
~/Library/Application Support/com.shihao.revisionnotes/notes.sqlite
```

On other platforms, Tauri uses its platform-specific application data directory. Opening an attachment creates a disposable copy in the application's cache directory. Changes made to that opened copy are not imported back into the note.

Everything stays on this device. There are no accounts, cloud sync, or network services. Drawings can be exported as PNG and individual notes as Markdown, DOCX, or PDF. Whole-database backup and encryption are not implemented. Use normal device backups. When copying the database manually, quit the app first so SQLite can finish its writes.

## Verify

```sh
npm run build
npm run check:i18n
npm run test:rust
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
npx playwright install chromium webkit
npm test
```

The Rust tests cover SQLite reopen persistence, exact attachment bytes, native file import, trash/restore behavior, invalid inputs, and immutable section completion dates after content removal and database reopen. Browser integration checks run in Chromium and WebKit and cover the note editor and markup: all brushes and shapes, rendered ink/erasure, selection movement, shape resizing, text styling, colors, ruler snapping, exported PNG bytes, photo markup, persistence, trash/restore, and narrow layouts. The native note and attachment flow, drawing persistence after quit/reopen, shape insertion, and PNG save dialog are also verified on macOS.

## Project structure

```text
src/App.tsx                   Note list, search, autosave, and lifecycle
src/components/NoteEditor.tsx Rich-text editor and paste/drop handling
src/components/Toolbar.tsx    Formatting and table controls
src/components/AttachmentNode.tsx Inline attachment rendering
src/storage.ts                Native IPC and browser preview storage
src/drawing/                  Editable drawings, Mac palette, color/text inspectors, and Canvas rendering
src/styles.css                App layout and editor styles
src-tauri/src/store.rs         SQLite persistence and Rust tests
src-tauri/src/lib.rs           Tauri commands and safe quit handling
tests/notes.spec.ts            Browser integration tests
tests/markup.spec.ts           Markup integration tests and visual previews
src/revisions/                Section anchors, immutable completion dates, schedules, and revision panel
tests/revisions.spec.ts        Section editing, reminders, persistence, and trash/restore checks
src/i18n/                     Chinese catalog, language preference, dates/counts/error translation
src-tauri/src/i18n.rs          Native menus and shared catalog lookup
tests/i18n.spec.ts             Chinese UI coverage and language switching checks
scripts/check-i18n.mjs         Translation and interpolation audit
```

Framework references: [Tauri 2](https://v2.tauri.app/), [Tiptap](https://tiptap.dev/docs/editor/introduction).

Large mixed-note frontend measurements are in [artifacts/large-note-performance.md](artifacts/large-note-performance.md). Use the explicit test-fixture build described there; normal compiled assets refuse browser startup. The benchmark creates disposable browser contexts with generated images/audio and never touches the desktop notes database. `PERF_RUNS` controls measured repetitions (default 5, plus one excluded warm-up); `PERF_ENGINES` selects Chromium/WebKit. Run builds and benchmarks sequentially to avoid CPU contention.

Actual macOS startup and SQLite saving measurements are in [artifacts/native-performance.md](artifacts/native-performance.md). The native benchmark shares the same generated note and uses a separate application identifier/data folder. Close its app before preparing each run. Timing hooks and the fixed test clock compile only into this explicitly selected benchmark build, never the normal app.
