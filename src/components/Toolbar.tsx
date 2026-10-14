import { t, useI18n } from '../i18n';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useToolbarLayout } from './useToolbarLayout';
import type { Editor } from '@tiptap/react';
import { ALargeSmall, SquarePen, ListChecks, Table2, Paperclip, PenTool, Bold, Italic, Underline, Strikethrough, Highlighter, Check, ChevronDown, Trash2, Plus, Minus, Bell, Share, Image, Mic, FileText } from 'lucide-react';
import type { ExportFormat } from '../export/notes';

interface Props {
  editor: Editor | null;
  disabled: boolean;
  readOnly: boolean;
  onNew: () => void;
  onAttach: () => void;
  onPhotos: () => void;
  onRecord: () => void;
  onShare: (format: ExportFormat) => void;
  onMarkup: () => void;
  markupActive: boolean;
  hasInk: boolean;
  search: ReactNode;
  onRevisions: () => void;
  revisionsActive: boolean;
  revisionCounts: { today: number; overdue: number };
}

const colors = [
  ['Yellow', '#f5d96b'], ['Green', '#b3d9a8'], ['Blue', '#a9cfee'], ['Purple', '#d6b1ea'], ['Pink', '#f1b4ca'],
] as const;

export function Toolbar({ editor, disabled, readOnly, onNew, onAttach, onPhotos, onRecord, onShare, onMarkup, markupActive, hasInk, search, onRevisions, revisionsActive, revisionCounts }: Props) {
  useI18n();
  const [menu, setMenu] = useState<'style' | 'table' | 'attachments' | 'share' | null>(null);
  const [color, setColor] = useState<string>(colors[0][1]);
  const [, render] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const shareRef = useRef<HTMLDivElement>(null);
  const layout = useToolbarLayout(headerRef, menuRef, rightRef, editor);
  const unavailable = disabled || !editor || readOnly;

  useEffect(() => {
    if (!editor) return;
    const listener = () => render(value => value + 1);
    editor.on('transaction', listener);
    return () => { editor.off('transaction', listener); };
  }, [editor]);

  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node) && !shareRef.current?.contains(event.target as Node)) setMenu(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, []);

  useEffect(() => { setMenu(null); }, [editor, readOnly]);

  const run = (action: (editor: Editor) => void, close = true) => {
    if (!editor || unavailable) return;
    action(editor);
    if (close) setMenu(null);
  };

  const dash = editor?.isActive('bulletList', { listStyle: 'dash' });
  const body = editor?.isActive('paragraph') && !editor.isActive('bulletList') && !editor.isActive('orderedList') && !editor.isActive('taskList') && !editor.isActive('blockquote');
  const block = (label: string, className: string, active: boolean | undefined, action: (editor: Editor) => void, marker?: ReactNode) =>
    <button className={`style-option ${className}`} role="menuitemradio" aria-label={label} aria-checked={!!active} onMouseDown={event => event.preventDefault()} onClick={() => run(action)}>
      <span className="style-check">{active && <Check size={15} />}</span><span className="style-label">{marker}{label}</span>
    </button>;

  return <header ref={headerRef} className={`editor-toolbar ${layout.wrapped ? 'toolbar-wrapped' : ''}`} style={{ '--toolbar-center': layout.center ? `${layout.center}px` : '50%', '--tools-max-width': `${layout.width}px`, '--toolbar-right-max': `${layout.rightWidth}px` } as CSSProperties} data-tauri-drag-region>
    <button className="icon-button new-button" onClick={onNew} disabled={disabled} title={t("New note (⌘N / Ctrl+N)")} aria-label={t("New note")}><SquarePen size={22} strokeWidth={1.65} /></button>
    <div className="toolbar-controls" ref={menuRef}>
      <div className="toolbar-pill">
        <button className={`icon-button style-trigger ${menu === 'style' ? 'active' : ''}`} aria-label={t("Text style")} aria-haspopup="menu" aria-expanded={menu === 'style'} disabled={unavailable} onMouseDown={event => event.preventDefault()} onClick={() => setMenu(menu === 'style' ? null : 'style')} title={t("Text style")}><ALargeSmall size={23} strokeWidth={1.6} /></button>
        <button className={`icon-button ${editor?.isActive('taskList') ? 'active' : ''}`} aria-label={t("Checklist")} aria-pressed={editor?.isActive('taskList') ?? false} disabled={unavailable} onMouseDown={event => event.preventDefault()} onClick={() => run(editor => editor.chain().focus().toggleTaskList().run())} title={t("Checklist")}><ListChecks size={22} strokeWidth={1.65} /></button>
        <button className={`icon-button ${menu === 'table' ? 'active' : ''}`} aria-label={t("Table")} aria-haspopup="menu" aria-expanded={menu === 'table'} disabled={unavailable} onMouseDown={event => event.preventDefault()} onClick={() => setMenu(menu === 'table' ? null : 'table')} title={t("Table")}><Table2 size={21} strokeWidth={1.65} /></button>
        <span className="toolbar-divider" />
        <button className={`icon-button ${menu === 'attachments' ? 'active' : ''}`} aria-label={t("Attachments")} aria-haspopup="menu" aria-expanded={menu === 'attachments'} disabled={unavailable} onMouseDown={event => event.preventDefault()} onClick={() => setMenu(menu === 'attachments' ? null : 'attachments')} title={t("Attachments")}><Paperclip size={21} strokeWidth={1.65} /></button>
        <button className={`icon-button markup-button ${markupActive ? 'active' : ''}`} aria-label={t("Markup")} aria-pressed={markupActive} disabled={disabled || !editor || (readOnly && !markupActive && !hasInk)} onMouseDown={event => event.preventDefault()} onClick={() => { setMenu(null); onMarkup(); }} title={t("Show or hide the markup palette")}><PenTool size={21} strokeWidth={1.65} /></button>
        <span className="toolbar-divider" />
        <button className={`icon-button revision-bell ${revisionsActive ? 'active' : ''}`} aria-label={t("Revision sections")} aria-pressed={revisionsActive} disabled={disabled || !editor} onMouseDown={event => event.preventDefault()} onClick={() => { setMenu(null); onRevisions(); }} title={t("{today} sections due today, {overdue} overdue", revisionCounts)}><Bell size={20} strokeWidth={1.65} /><span className="revision-bell-counts" aria-label={t("{today} sections due today, {overdue} overdue", revisionCounts)}><span className="revision-today">{revisionCounts.today}</span><span className="revision-count-divider" aria-hidden="true">|</span><span className="revision-overdue">{revisionCounts.overdue}</span></span></button>
      </div>
      {menu === 'attachments' && !unavailable && <div className="popover attachment-popover" role="menu" aria-label={t('Attachments')}>
        {[[t('Choose Photo or Video'), Image, onPhotos], [t('Record Audio'), Mic, onRecord], [t('Attach File'), Paperclip, onAttach]].map(([label, Icon, action]) => {
          const Symbol = Icon as typeof Image;
          return <button key={String(label)} className="table-option" role="menuitem" onClick={() => { setMenu(null); (action as () => void)(); }}><Symbol size={17} />{String(label)}</button>;
        })}
      </div>}
      {menu === 'style' && !unavailable && <div className="popover style-popover" role="menu" aria-label={t("Formatting")}>
        <div className="inline-styles">
          {[
            { label: t("Bold"), icon: Bold, active: editor?.isActive('bold'), action: (e: Editor) => e.chain().focus().toggleBold().run() },
            { label: t("Italic"), icon: Italic, active: editor?.isActive('italic'), action: (e: Editor) => e.chain().focus().toggleItalic().run() },
            { label: t("Underline"), icon: Underline, active: editor?.isActive('underline'), action: (e: Editor) => e.chain().focus().toggleUnderline().run() },
            { label: t("Strikethrough"), icon: Strikethrough, active: editor?.isActive('strike'), action: (e: Editor) => e.chain().focus().toggleStrike().run() },
            { label: t("Highlight"), icon: Highlighter, active: editor?.isActive('highlight'), action: (e: Editor) => e.chain().focus().toggleHighlight({ color }).run() },
          ].map(({ label, icon: Icon, active, action }) => <button key={label} className={`icon-button ${active ? 'active' : ''}`} role="menuitemcheckbox" aria-label={label} aria-checked={!!active} title={label} onMouseDown={event => event.preventDefault()} onClick={() => run(action, false)}><Icon size={19} strokeWidth={1.9} /></button>)}
        </div>
        <div className="highlight-colors" aria-label={t("Highlight colors")}>
          <span>{t("Highlight")}</span>
          {colors.map(([name, value]) => <button key={name} aria-label={t("{color} highlight", { color: t(name) })} aria-pressed={color === value} className={`color-swatch ${color === value ? 'selected' : ''}`} style={{ backgroundColor: value }} title={t(name)} onMouseDown={event => event.preventDefault()} onClick={() => { setColor(value); if (editor?.isActive('highlight')) run(editor => editor.chain().focus().setHighlight({ color: value }).run(), false); }}>{color === value && <Check size={11} />}</button>)}
        </div>
        <div className="menu-separator" />
        {block(t("Title"), 'title-option', editor?.isActive('heading', { level: 1 }), editor => editor.chain().focus().setHeading({ level: 1 }).run())}
        {block(t("Heading"), 'heading-option', editor?.isActive('heading', { level: 2 }), editor => editor.chain().focus().setHeading({ level: 2 }).run())}
        {block(t("Subheading"), 'subheading-option', editor?.isActive('heading', { level: 3 }), editor => editor.chain().focus().setHeading({ level: 3 }).run())}
        {block(t("Body"), '', body, editor => editor.chain().focus().clearNodes().setParagraph().run())}
        {block(t("Monostyled"), 'mono-option', editor?.isActive('codeBlock'), editor => editor.chain().focus().toggleCodeBlock().run())}
        <div className="menu-separator" />
        {block(t("Bulleted List"), '', editor?.isActive('bulletList') && !dash, editor => {
          if (editor.isActive('bulletList')) {
            if (editor.isActive('bulletList', { listStyle: 'dash' })) editor.chain().focus().updateAttributes('bulletList', { listStyle: 'bullet' }).run();
            else editor.chain().focus().toggleBulletList().run();
          } else editor.chain().focus().toggleBulletList().updateAttributes('bulletList', { listStyle: 'bullet' }).run();
        }, <span className="list-marker">•</span>)}
        {block(t("Dashed List"), '', dash, editor => {
          if (editor.isActive('bulletList', { listStyle: 'dash' })) editor.chain().focus().toggleBulletList().run();
          else if (editor.isActive('bulletList')) editor.chain().focus().updateAttributes('bulletList', { listStyle: 'dash' }).run();
          else editor.chain().focus().toggleBulletList().updateAttributes('bulletList', { listStyle: 'dash' }).run();
        }, <span className="list-marker">–</span>)}
        {block(t("Numbered List"), '', editor?.isActive('orderedList'), editor => editor.chain().focus().toggleOrderedList().run(), <span className="list-marker">1.</span>)}
        <div className="menu-separator" />
        {block(t("Block Quote"), '', editor?.isActive('blockquote'), editor => editor.chain().focus().toggleBlockquote().run(), <span className="quote-marker" />)}
      </div>}
      {menu === 'table' && !unavailable && <div className="popover table-popover" role="menu" aria-label={t("Table options")}>
        {editor?.isActive('table') ? <>
          <div className="popover-caption">{t("EDIT TABLE")}</div>
          {[
            { label: t("Add row below"), icon: Plus, action: (e: Editor) => e.chain().focus().addRowAfter().run() },
            { label: t("Add column after"), icon: Plus, action: (e: Editor) => e.chain().focus().addColumnAfter().run() },
            { label: t("Remove row"), icon: Minus, action: (e: Editor) => e.chain().focus().deleteRow().run() },
            { label: t("Remove column"), icon: Minus, action: (e: Editor) => e.chain().focus().deleteColumn().run() },
            { label: t("Toggle header row"), icon: Table2, action: (e: Editor) => e.chain().focus().toggleHeaderRow().run() },
            { label: t("Delete table"), icon: Trash2, action: (e: Editor) => e.chain().focus().deleteTable().run() },
          ].map(({ label, icon: Icon, action }) => <button key={label} className={`table-option ${label === t("Delete table") ? 'danger-text' : ''}`} role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => run(action)}><Icon size={15} />{label}</button>)}
        </> : <>
          <div className="popover-caption">{t("INSERT TABLE")}</div>
          <div className="table-preview" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i} />)}</div>
          <button className="insert-table" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => run(editor => editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: false }).run())}>{t("Insert 2 × 3 table")} <ChevronDown size={14} /></button>
          <p>{t("Tab moves to the next cell.")}</p>
        </>}
      </div>}
    </div>
    <div ref={shareRef} className="toolbar-share" style={{ left: `calc(${layout.center}px + ${layout.width / 2}px + 12px)` }}>
      <button className={`icon-button share-trigger ${menu === 'share' ? 'active' : ''}`} aria-label={t('Share note')} title={t('Share note')} aria-haspopup="menu" aria-expanded={menu === 'share'} disabled={disabled || !editor} onClick={() => setMenu(menu === 'share' ? null : 'share')}><Share size={21} strokeWidth={1.65} /></button>
      {menu === 'share' && <div className="popover share-popover" role="menu" aria-label={t('Share note')}>
        {(['markdown', 'docx', 'pdf', 'wechat'] as const).map(format => <button key={format} className="table-option" role="menuitem" onClick={() => { setMenu(null); onShare(format); }}><FileText size={16} />{t({ markdown: 'Save as Markdown', docx: 'Save as DOCX', pdf: 'Save as PDF', wechat: 'Send PDF to WeChat' }[format])}</button>)}
      </div>}
    </div>
    <div ref={rightRef} className="toolbar-right">{search}</div>
  </header>;
}
