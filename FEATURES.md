# Features

A guide to using Revision Notes. For setup, see [README.md](README.md); implementation details are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Notes and editing

- Notes are sorted by last edit and grouped into Today, Yesterday, recent days, and months.
- The first nonempty line becomes the note title; the sidebar extracts a preview automatically. A welcome note is created on first launch.
- Every edit saves automatically. Save failures remain visible with a retry action, and pending edits save before closing the window or quitting.
- Search covers note titles, text, and inline attachment names.
- Text styles include Title, Heading, Subheading, Body, Monostyled, bulleted/dashed/numbered lists, and block quotes.
- Inline formatting includes bold, italic, underline, strikethrough, and five highlight colors.
- Checklists support nested items and persistent checked states.
- Tables are editable and resizable. Add or remove rows and columns, toggle the header row, or delete the table. Tab moves between cells.

## Links

Select text and right-click **Insert link** to attach a web, email, or telephone address. On macOS, link commands extend the existing system context menu: Cut/Copy/Paste, Look Up, Translate, spelling suggestions, substitutions, fonts, speech, and Services remain available.

Right-click an existing link to edit or open it. **Remove link** sits at the far left of the Edit link dialog footer, beside Cancel and Save link. Removing a link keeps its text and supports undo. **⌘K / Ctrl+K** opens the link menu at the current selection; at a caret, the dialog can insert display text. Link changes save automatically and support undo/redo.

## Revision sections and reminders

Select text in the note and click **Revision sections** (the bell in the toolbar). Choose **Create section**, give it a name and optional description, and set its **First completed** date. It defaults to now and can be changed before creation. New sections default to `1, 3, 7, 15, 30` days; you can change these intervals. Completion dates use `YYYY-MM-DD` with separate 24-hour and minute controls. The selection includes the whole paragraphs it touches, including headings, code blocks, and paragraphs in lists or tables. Inline attachments can also be included. The page-wide ink layer is independent of these paragraph sections.

Separate reminder intervals with English commas, Chinese commas, or spaces. Full-width digits also work: `１，３ ７,１５ ３０` means 1, 3, 7, 15, and 30 days. Each interval must be a whole number from 1 to 3650.

Every section has its own permanent first completion date. If you finish five paragraphs on October 1 and create a section with `3, 7`, its reviews are October 4 and October 8 at the completion time. A second section finished October 3 has reviews on October 6 and October 10. Editing either section later does not move those dates. Intervals advance by local calendar days, preserving the completion time across daylight-saving changes. Dates are displayed in the device's local timezone.

Click a section's name to highlight and locate its linked paragraphs, view the schedule, edit its name/description/intervals, or check a review off. Completing a review does not move the remaining dates. You can uncheck a review to make it pending again. Section and review management do not change the note's last edit time or its position in the note list.

Paragraph links survive rewriting, formatting, splits, and joins. Splitting within a paragraph keeps both parts in the section. Pressing Return at the end of an ordinary top-level section paragraph starts an unassigned paragraph so later writing can become a separate section. Joining paragraphs from different sections preserves both links. A paragraph can belong to multiple sections when explicitly selected again. Pasted paragraphs outside a linked paragraph start without section links. Inserting paragraphs inside linked content can extend that section; selecting content for a new section is a deliberate action. In lists, normal list editing may extend the existing section—select later material as a separate section when it should have its own schedule.

If all linked content is deleted or becomes empty, the section stays with **Content removed**, and its reminders remain until you delete the section. Deleting a section removes its reminder schedule and paragraph links; the note's content stays intact. Notes in Recently Deleted pause their reminders. Restoring a note restores its pending reviews with the original dates.

The toolbar bell shows only sections in the current note. Section cards show their name, completion date, optional description, and schedule without duplicating the linked note text. Section names are yellow for today and red for overdue, with red taking priority until past reviews are completed. **Revision reminders** in the sidebar shows two filters across all active notes: **Overdue** lists only overdue reviews, and **All scheduled** includes today and upcoming reviews as well. Click a section name to jump to its first nonempty content, including repeated clicks and zoomed notes. The separate chevron expands or collapses its details. Choose a reminder item to open its note and jump to the section while keeping the global reminder list open, or **Mark reviewed** to complete that one review. Reminder status follows local calendar days: the entire scheduled day is yellow, and the next day onward is red. One dashed outline surrounds each contiguous run of a section's content, including its headings, list items, quotes and tables. Disconnected anchors get separate outlines without including unrelated paragraphs. These overlays do not alter note content or text layout and scale with note zoom.

The note card shows a yellow dot when it has sections due today, or a red dot if any section is overdue. The note's bell shows **yellow today | red overdue** section counts. The sidebar's Revision reminders badge shows the total number of distinct sections due today or overdue across active notes. Multiple pending intervals in one section count once; any overdue interval takes priority. **Complete section review** completes all of that section's current/past reviews, preserves future intervals and original dates, and removes its outlines. Individual reminder checkboxes and **Mark reviewed** still complete just that scheduled review. Counts refresh at local midnight and when the app regains focus. Missed reviews remain due when you reopen the app. This version provides in-app reminders; it does not deliver operating-system notifications while the application is closed.

The global schedule refreshes when the system timezone changes and the app regains focus.

## Attachments and sharing

Files and inline images can be added through the attachment menu, drag-and-drop, or paste. Native file cards open a copy in the default application. Attachments are stored with the note, so removing their source file does not break them. Changes to an opened copy are not imported back into the note.

The paperclip opens **Choose Photo or Video**, **Record Audio**, and **Attach File**. On macOS 13+, the media option opens the system Photos library picker. The file option opens the native file picker. Audio recording uses the native macOS audio interface in the desktop app, requests microphone permission only when Start recording is pressed, supports stopping, listening back, and recording again, and stores the result as an ordinary audio attachment. Closing the recorder releases the microphone. Photos, videos, and audio remain local attachments; the 20 MB attachment limit also applies to imported media and recordings.

The standalone share button beside the six-tool group offers Markdown, DOCX, PDF, and **Send PDF to WeChat**. Markdown keeps linked attachments and rendered drawings in a sibling note-title `.assets` folder. DOCX preserves editable text, basic formatting, checklists, tables, links, and images; page-wide markup is appended as drawing images. macOS PDF export uses WebKit's paginated print rendering, preserving selectable Chinese text and the displayed placement of page-wide ink without app controls or revision outlines. Audio/video attachments appear as file labels in DOCX/PDF; the Markdown export includes their original bytes.

The WeChat action prepares a PDF and opens the installed WeChat share service when available. Otherwise, it copies the PDF file to the macOS clipboard and opens WeChat: choose a chat, press ⌘V, then send. The app never chooses a recipient or sends automatically. Recording and export do not change section completion dates or note edit times.

The audio recorder stays in the note body while text remains editable. It does not shift existing text or page-positioned ink. Stop to preview the recording, then add it. Closing the card, switching notes, exporting, or quitting finishes and saves an active recording to its original note. Closing while microphone permission is pending cancels the pending recording.

## Drawing and markup

The palette is inspired by Apple Notes for Mac. Signature and overflow menus are omitted.

Click **Markup** in the note toolbar to show or hide the floating palette. The note body, top toolbar, and note list stay in place. Opening the palette does not insert content or change the note's edit time. With an ink tool active, draw anywhere in the body: over the title, across paragraphs, in either margin, or below the text. Ink is a separate layer stored on the document, so adding a mark never pushes text down. **Write in note** switches to text editing while keeping the palette open; selecting a brush or selection tool switches back to ink. For photos, use **Mark up image** below the attachment; the original photo is preserved beneath the drawing.

The compact floating toolbar contains selection, drawing tools, ink color, shapes, and text. Its brush menu has five wavy width samples and Pen, Monoline, Marker, Pencil, Crayon, Fountain Pen, Reed, Watercolor, and Eraser. The brushes have different pressure, nib, texture, and transparency behavior. Pressure responds to supported pen input; a mouse or trackpad also works.

- **Selection:** click a shape on its outline or inside it to select it, or drag a rectangle around strokes. Drag a selected shape to move it. Delete/Backspace or the selection trash button removes it; drawing undo can restore it. Click Selection again to choose freehand lasso selection. Selected objects can be recolored, duplicated, deleted, or nudged with arrow keys (Shift moves ten pixels).
- **Eraser:** choose Object eraser to remove whole strokes or Pixel eraser to erase only touched ink. Erasure leaves an attached original photo intact.
- **Colors:** use the color strip/grid or Show Colors for a wheel, RGB sliders, brightness, opacity, hex entry, and saved color swatches. Pick from drawing samples a color from the canvas.
- **Shapes:** line, arrow, rectangle, rounded rectangle, ellipse, speech bubble, star, and hexagon. Choosing a shape inserts it immediately, as in Apple Notes for Mac. Drag to move it; drag blue handles to resize. Hold Shift on a corner to preserve proportions, or on a line endpoint to constrain its angle.
- **Text:** clicking the A button adds editable text. The floating color/Aa inspector supplies text colors, bold, italic, underline, strikethrough, size, font family, and alignment.
- **Ruler:** the header button shows a draggable, rotatable ruler for straight strokes. Rotate with its round handle or use the angle controls.
- **Export:** save the ink as a PNG through a native save dialog. Export uses up to 2× resolution, capped at 16 megapixels and 8192 pixels per side for long notes.

Completed strokes and text edits autosave with the note, including editable vector data. Ink blends into the note without a framed canvas, drawing header, separate page, or Done button. The body grows downward to preserve strokes beyond its initial height. Ink scrolls with the document, and new shapes/text appear in the visible part of the body. Its size stays fixed when resizing the window, with horizontal positions measured from the page center. Ink is positioned on the page; it does not automatically track rewritten or reflowed words. Switching notes or hiding the palette commits the current gesture. Undo/redo stays local to the open drawing session, with up to 75 undo steps, separate from typed-text undo. Deleting and restoring a note preserves its drawings. Native close/quit also commits an in-progress drawing before flushing saves.

Older inline drawings are projected into the page layer when you edit them. Their original space and source data remain intact. Simply viewing them does not save a conversion; the updated layer is saved with the next actual ink edit.

This is an approximation of Apple's tools, not a PencilKit integration. Brush textures are rendered locally in Canvas; automatic handwriting recognition, signatures, native color profiles/HDR, and shape recognition are not included. The text alignment controls are saved, but justification renders like left alignment for the current single-line text labels.

## Sidebar and appearance

Right-click a note in the list and choose **Delete note** to move that specific note to Recently Deleted. Right-click a deleted note to restore it. Shift+F10 opens the same menu from the keyboard. Deletion remains recoverable and keeps formatting, drawings, attachments and revision dates.

Four buttons in one row above Revision reminders switch **EN / 中** (showing only the target language), open **Recently Deleted**, choose a **paper theme** (palette icon), and toggle **moon/sun** dark mode. The toolbar centers its six editing tools over the whole note workspace, with a standalone share button to their right. Opening or closing a revision panel does not move the tools. Word count floats at the bottom right of the note body with a transparent background and stays visible when scrolling. Search remains at the right of the toolbar. macOS window controls occupy a compact draggable row above the app toolbar. The sidebar shows one note-count badge. The paper-theme chooser offers Default (the original appearance), White paper, Warm paper, Green, Blue, Gray (charcoal paper), and Lavender. Preferences are saved on this device, independently of note content. Every paper uses the same dark palette when dark mode is enabled; turning it off returns to the selected paper. Neutral dark ink becomes light in dark-paper previews for readability, while saved ink colors, attached images, and PNG exports remain unchanged.

Drag the divider between the notes list and note body to resize the sidebar between 240 and 440 logical pixels. Smaller windows constrain the maximum further to leave at least 470 pixels for the workspace. The preferred width is remembered and restored after expanding the window. Double-click the divider to return to the automatic width. A focused divider also supports left/right arrows (10 pixels, or 30 with Shift), Home and End.

## Language / 语言

The interface defaults to **Simplified Chinese**. The language button above Revision reminders shows **EN** in Chinese mode and **中** in English mode. Click it to switch languages. The choice is saved on this device and applies immediately without reopening the note. Note titles, text, attachment filenames, drawing labels, and revision section names/descriptions are user content and are never translated or rewritten.

Native app menus and dialog titles follow the selected language. Common native context-menu commands and their submenus also follow it, including dynamic Look Up/Translate labels. Service-provider entries, spelling suggestions, OS-owned dialogs/panels, and operating-system error details retain their system/provider language. The app bundle and identifier stay **Revision Notes** to preserve installation and data paths.

Dates use the selected language; completion dates use `YYYY-MM-DD` and time uses a 24-hour clock. Chinese and English word counts are supported. Drawing font choices include 苹方, 宋体, and 黑体 on systems that provide them. Switching interface language keeps typography and layout geometry consistent; translated labels and date text can differ in length.

## App zoom

Use **⌘+ / ⌘−** (Ctrl+ / Ctrl− on Windows/Linux) to enlarge or shrink typography throughout the app, including the sidebar, toolbar, menus, revision panels and note body in 10% steps from 50% to 250%. **⌘0 / Ctrl0** resets to 100%. The percentage appears briefly only when the zoom level changes, then disappears; it is not shown when opening a note or reopening the app. The preference is saved on this device, applies across notes, and leaves note formatting, edit times, and revision dates unchanged.

The 100% baseline uses the platform's CSS system font (`message-box`) and logical screen pixels. The WebView and OS already account for display resolution/scaling; the app does not multiply text size by Retina pixel density. Text and ink share the same zoomed note surface, while the sidebar and toolbars use the same multiplier for their text; native window controls keep their system size. Ink input is converted back to document coordinates, so strokes and object handles remain usable at every zoom level. As with other text layout changes, paragraph wrapping can change while page-positioned ink remains anchored to the page.

## Keyboard shortcuts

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

## Current limits

- Reminders are in-app only; there are no operating-system notifications while the app is closed.
- Recently Deleted retains notes indefinitely. Permanent deletion is not implemented.
- Whole-database backup and encryption are not built in. See [data storage and backups](ARCHITECTURE.md#data-storage-and-backups).
- There are no accounts or cloud sync.
- Markup limits, export differences, and file-size limits are described in their sections above. The optional browser test fixture is documented in [DEVELOPMENT.md](DEVELOPMENT.md#browser-test-fixture).
