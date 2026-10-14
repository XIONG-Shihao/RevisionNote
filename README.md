# Revision Notes

A local desktop notes app with rich-text editing, drawing, attachments, and revision reminders for individual sections. Its layout is inspired by Apple Notes, with a chronological note list and a note editor.

Built with **Tauri 2, Rust, React, TypeScript, and Tiptap**. The current packaged and tested platform is **macOS**; Windows and Linux packaging requires additional configuration and testing.

## Highlights

- Rich text, checklists, tables, links, and automatic saving.
- Section-based revision schedules with fixed first-completion dates.
- Drawing anywhere in the note body, photo markup, and editable shapes.
- Local file, photo/video, and audio attachments; recording while editing.
- Markdown, DOCX, and PDF exports, including a PDF handoff to WeChat.
- Chinese/English interface, paper themes, dark mode, and app-wide zoom.

See [FEATURES.md](FEATURES.md) for usage, shortcuts, and limitations.

## Requirements

- macOS 13 or later.
- Node.js 22.12 or later and npm.
- A current stable Rust toolchain.
- Xcode Command Line Tools.

For other platforms, see the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

## Getting started

```sh
npm ci
npm run dev
```

This starts the native desktop app with embedded assets. It does not start a web server. See [DEVELOPMENT.md](DEVELOPMENT.md) for the development workflow.

## Build

```sh
npm run build:app
```

The macOS application is written to `dist/Revision Notes.app`.

## Checks

```sh
npm run build
npm run check:i18n
npm run test:rust
npx playwright install chromium webkit
npm test
```

See [development checks](DEVELOPMENT.md#verification) for native tests, linting, and desktop-only verification.

## Local data

Notes and attachments are stored locally in SQLite. The app has no accounts, cloud sync, or network service, and normal builds cannot run in a browser. See [storage and backups](ARCHITECTURE.md#data-storage-and-backups) for the data location and backup guidance.

## Documentation

| Document | Contents |
| --- | --- |
| [FEATURES.md](FEATURES.md) | User guide, reminders, markup, sharing, appearance, and shortcuts |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Application structure, native bridge, persistence, and document model |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Builds, tests, project map, cache cleanup, and benchmarks |
| [Frontend performance report](artifacts/large-note-performance.md) | Large-note measurements in Chromium and WebKit |
| [macOS performance report](artifacts/native-performance.md) | Actual app startup and SQLite saving measurements |
