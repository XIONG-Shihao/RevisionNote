import { t, useI18n, getLocale, wordCount } from '../i18n';
import { useEffect, useRef, useState, useCallback, useMemo, type CSSProperties } from 'react';
import { EditorContent, useEditor, type Editor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import { Extension, getMarkRange } from '@tiptap/core';
import { AttachmentNode } from './AttachmentNode';
import { DrawingNode } from '../drawing/DrawingNode';
import { RevisionSections } from '../revisions/RevisionSections';
import { PageInk, PageInkPreview } from '../drawing/PageInk';
import type { Drawing } from '../drawing/model';
import { useSystemNoteFont } from '../zoom';
import type { Note } from '../types';
import { RevisionOutlines } from '../revisions/RevisionOutlines';
import { storage } from '../storage';
import { NoteLinks, type LinkTarget } from './NoteLinks';
import { sectionsOf } from '../revisions/model';

const ListStyle = Extension.create({
  name: 'listStyle',
  addGlobalAttributes() {
    return [{ types: ['bulletList'], attributes: { listStyle: {
      default: 'bullet',
      parseHTML: element => element.getAttribute('data-list-style') || 'bullet',
      renderHTML: attributes => ({ 'data-list-style': attributes.listStyle }),
    } } }];
  },
});

interface Props {
  note: Note;
  zoom: number;
  now: number;
  readOnly: boolean;
  disabled: boolean;
  markupActive: boolean;
  onChange: (id: string, content: JSONContent, text: string, metadataOnly?: boolean) => void;
  onReady: (editor: Editor | null) => void;
  onRecordingHost: (host: HTMLDivElement | null) => void;
  onFiles: (files: File[], editor: Editor) => void;
}

export function NoteEditor({ note, zoom, now, readOnly, disabled, markupActive, onChange, onReady, onFiles, onRecordingHost }: Props) {
  const locale = useI18n();
  const systemFont = useSystemNoteFont();
  const words = useMemo(() => wordCount(note.text), [note.text, locale]);
  const filesHandler = useRef(onFiles);
  filesHandler.current = onFiles;
  const editorRef = useRef<Editor | null>(null);
  const [linkTarget, setLinkTarget] = useState<LinkTarget | null>(null);
  const contextTarget = useRef<(LinkTarget & { token: string }) | null>(null);
  const closeLink = useCallback(() => setLinkTarget(null), []);
  useEffect(closeLink, [readOnly, disabled, closeLink]);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false }, trailingNode: { notAfter: ['paragraph'] } }),
      TaskList, TaskItem.configure({ nested: true, a11y: { checkboxLabel: node => t("Task item checkbox for {text}", { text: node.textContent || t("empty task item") }) } }),
      TableKit.configure({ table: { resizable: true } }),
      Highlight.configure({ multicolor: true }),
      Placeholder.configure({ placeholder: ({ node }) => node.type.name === 'heading' ? t("Title") : t("Start writing…") }),
      ListStyle, AttachmentNode, DrawingNode, PageInk, RevisionSections,
    ],
    content: note.content,
    editable: !readOnly,
    editorProps: {
      attributes: { class: 'note-document', 'aria-label': t("Note body"), role: 'textbox', 'aria-multiline': 'true', 'data-note-id': note.id, spellcheck: 'true' },
      handleDOMEvents: {
        contextmenu: (view, event) => {
          const current = editorRef.current;
          if (!current?.isEditable || markupActive || !(event.target instanceof Element) || event.target.closest('.attachment-node,[data-node-view-wrapper]')) return false;
          const native = !!window.__revisionNoteNativeMenu;
          if (!native) event.preventDefault();
          const position = view.posAtCoords({ left: event.clientX, top: event.clientY });
          const selection = view.state.selection;
          const outside = position && (selection.empty || position.pos < selection.from || position.pos > selection.to);
          // Let WebKit keep its native word/selection behavior. Link editing can
          // remember the whole mark without selecting it for Cut/Copy.
          if (!native && outside) current.commands.setTextSelection(position.pos);
          const selected = current.state.selection;
          const cursor = position?.pos ?? selected.from;
          const range = getMarkRange(current.state.doc.resolve(cursor), current.schema.marks.link);
          const href = range ? current.state.doc.nodeAt(range.from)?.marks.find(mark => mark.type.name === 'link')?.attrs.href ?? '' : '';
          const from = range?.from ?? (outside ? cursor : selected.from), to = range?.to ?? (outside ? cursor : selected.to);
          const target = { x: event.clientX, y: event.clientY, from, to, selectionFrom: selected.from, selectionTo: selected.to, href, token: crypto.randomUUID() };
          contextTarget.current = target;
          if (native) window.__revisionNoteLinkContext = { token: target.token, labels: { edit: target.href ? t('Edit link') : t('Insert link'), ...(target.href ? { open: t('Open link'), remove: t('Remove link') } : {}) } };
          else setLinkTarget(target);
          return !native;
        },
      },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (!files.length || !editorRef.current || readOnly) return false;
        event.preventDefault();
        filesHandler.current(files, editorRef.current);
        return true;
      },
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (!files.length || !editorRef.current || readOnly) return false;
        event.preventDefault();
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (position) editorRef.current.commands.setTextSelection(position.pos);
        filesHandler.current(files, editorRef.current);
        return true;
      },
    },
    onUpdate: ({ editor, transaction }) => onChange(note.id, editor.getJSON(), editor.getText({ blockSeparator: '\n' }), !!transaction.getMeta('revisionMetadata')),
  });

  useEffect(() => {
    if (!editor) return;
    editor.view.setProps({ attributes: { ...editor.options.editorProps.attributes, 'aria-label': t("Note body"), lang: locale } });
    editor.view.dispatch(editor.state.tr.setMeta('localeChanged', true));
    // Tiptap task NodeViews cache their accessible labels; refresh only their controls.
    editor.state.doc.descendants((node, position) => {
      if (node.type.name !== 'taskItem') return;
      const dom = editor.view.nodeDOM(position);
      if (!(dom instanceof HTMLElement)) return;
      const label = t("Task item checkbox for {text}", { text: node.textContent || t("empty task item") });
      dom.querySelector('input[type="checkbox"]')?.setAttribute('aria-label', label);
      const hidden = dom.querySelector('label > span');
      if (hidden) hidden.textContent = label;
    });
  }, [editor, locale]);

  useEffect(() => {
    editor?.setEditable(!readOnly && !disabled, false);
  }, [editor, readOnly, disabled]);

  useEffect(() => {
    editorRef.current = editor;
    onReady(editor);
    return () => { editorRef.current = null; onReady(null); };
  }, [editor, onReady]);

  useEffect(() => {
    if (!editor) return;
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || !editor.isFocused || !editor.isEditable) return;
      event.preventDefault();
      if (editor.isActive('link')) editor.commands.extendMarkRange('link');
      const { from, to } = editor.state.selection;
      const box = editor.view.dom.getBoundingClientRect();
      setLinkTarget({ x: box.left + 20, y: box.top + 20, from, to, href: editor.getAttributes('link').href ?? '' });
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [editor]);

  useEffect(() => {
    const clearContext = () => { window.__revisionNoteLinkContext = null; contextTarget.current = null; };
    const linkAction = (event: Event) => {
      const { action, token } = (event as CustomEvent<{ action: string; token: string }>).detail;
      const target = contextTarget.current;
      if (!target || token !== target.token || !editor || editor.isDestroyed || !editor.isEditable) return;
      if (action === 'edit') setLinkTarget({ ...target, dialog: true });
      if (action === 'remove') { editor.chain().setTextSelection({ from: target.from, to: target.to }).unsetLink().run(); editor.view.focus(); }
      if (action === 'open' && target.href) void storage.openLink(target.href).catch(() => undefined);
    };
    document.addEventListener('contextmenu', clearContext, true);
    window.addEventListener('revision-note-link-action', linkAction);
    return () => { clearContext(); document.removeEventListener('contextmenu', clearContext, true); window.removeEventListener('revision-note-link-action', linkAction); };
  }, [editor]);

  const ink = note.content.attrs?.pageInk as Drawing | null;
  return <div className="note-surface"><div className={`document-scroll ${markupActive ? 'markup-open' : ''}`}>
    <div className="note-page" data-zoom={zoom} data-system-font-size={systemFont.size} style={{ zoom: zoom / 100, '--note-base-font-size': systemFont.size, '--note-system-font': systemFont.family, '--saved-ink-height': `${ink?.height ?? 0}px` } as CSSProperties}>
      <div className="note-page-content">
        <div className="note-date">{new Date(note.updatedAt).toLocaleString(getLocale(), { month: 'long', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</div>
        {readOnly && <div className="trash-banner">{t("This note is in Recently Deleted. Restore it to keep writing.")}</div>}
        <EditorContent editor={editor} />
        {!readOnly && <div className="document-bottom-space" onClick={() => { if (!markupActive) editor?.commands.focus('end'); }} />}
      </div>
      <RevisionOutlines editor={editor} sections={sectionsOf(note.content)} now={now} zoom={zoom} paused={readOnly} />
      {ink && <PageInkPreview drawing={ink} />}
    </div>
  </div><div ref={onRecordingHost} className="note-recording-host" />{linkTarget && editor && <NoteLinks key={`${linkTarget.from}-${linkTarget.to}-${linkTarget.x}-${linkTarget.y}`} editor={editor} target={linkTarget} onClose={closeLink} />}<span className="note-word-count" title={t("{count} words", { count: words })}>{t("{count} words", { count: words })}</span></div>;
}
