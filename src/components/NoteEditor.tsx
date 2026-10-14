import { t, useI18n, getLocale, wordCount } from '../i18n';
import { useEffect, useRef, type CSSProperties } from 'react';
import { EditorContent, useEditor, type Editor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import { Extension } from '@tiptap/core';
import { AttachmentNode } from './AttachmentNode';
import { DrawingNode } from '../drawing/DrawingNode';
import { RevisionSections } from '../revisions/RevisionSections';
import { PageInk, PageInkPreview } from '../drawing/PageInk';
import type { Drawing } from '../drawing/model';
import { useSystemNoteFont } from '../zoom';
import type { Note } from '../types';
import { RevisionOutlines } from '../revisions/RevisionOutlines';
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
  onFiles: (files: File[], editor: Editor) => void;
}

export function NoteEditor({ note, zoom, now, readOnly, disabled, markupActive, onChange, onReady, onFiles }: Props) {
  const locale = useI18n();
  const systemFont = useSystemNoteFont();
  const filesHandler = useRef(onFiles);
  filesHandler.current = onFiles;
  const editorRef = useRef<Editor | null>(null);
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
      attributes: { class: 'note-document', 'aria-label': t("Note body"), role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true' },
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
  </div><span className="note-word-count" title={t("{count} words", { count: wordCount(note.text) })}>{t("{count} words", { count: wordCount(note.text) })}</span></div>;
}
