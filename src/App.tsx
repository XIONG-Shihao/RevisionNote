import { nativeMenuChinese } from './i18n/nativeMenus';
import { t, useI18n, countText, errorText } from './i18n';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Editor, JSONContent } from '@tiptap/react';
import { getText, getTextSerializersFromSchema } from '@tiptap/core';
import { invoke } from '@tauri-apps/api/core';
import { Search, X, PanelLeft, Check, LoaderCircle, AlertCircle, FileText, SquarePen, Bell } from 'lucide-react';
import { desktop, SaveQueue, storage, type SaveStatus } from './storage';
import { useAppearance } from './appearance';
import { SidebarAppearance } from './components/SidebarAppearance';
import { NoteContextMenu, type NoteMenuTarget } from './components/NoteContextMenu';
import { initialZoom, saveZoom, MIN_ZOOM, MAX_ZOOM } from './zoom';
import { useSidebarWidth } from './sidebar';
import { SidebarResizer } from './components/SidebarResizer';
import { groupNotes, notePreview, shortDate } from './dates';
import type { Note, Attachment } from './types';
import { createWelcome } from './welcome';
import { Toolbar } from './components/Toolbar';
import { NoteEditor } from './components/NoteEditor';
import { DrawingContext, type DrawingSession } from './drawing/DrawingNode';
import { DrawingEditor } from './drawing/DrawingEditor';
import { createDrawing, type Drawing } from './drawing/model';
import { preparePageInk } from './drawing/PageInk';
import { RevisionPanel } from './revisions/RevisionPanel';
import { writeSections } from './revisions/RevisionSections';
import { revisionSummary, preserveCompletionDates, type RevisionSection } from './revisions/model';
import { AudioRecorder, type AudioRecorderHandle } from './components/AudioRecorder';
import { buildNoteExport, type ExportFormat } from './export/notes';

export default function App() {
  const locale = useI18n();
  const appearance = useAppearance();
  const sidebar = useSidebarWidth();
  const [noteMenu, setNoteMenu] = useState<NoteMenuTarget | null>(null);
  const dismissNoteMenu = useCallback(() => setNoteMenu(null), []);
  useEffect(dismissNoteMenu, [locale, appearance.theme, appearance.dark, dismissNoteMenu]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const liveEditor = useRef<Editor | null>(null);
  const [search, setSearch] = useState('');
  const [trash, setTrash] = useState(false);
  const [zoom, setZoom] = useState(initialZoom);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const adjustZoom = useCallback((change: number | 'reset') => {
    markupFlush.current?.(); dismissNoteMenu();
    const value = change === 'reset' ? 100 : Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomRef.current + change));
    if (value === zoomRef.current) return;
    zoomRef.current = value; setZoom(value); saveZoom(value);
    setToast({ key: "Zoom {count}%", count: value });
  }, []);
  const [collapsed, setCollapsed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [busy, setBusy] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [recording, setRecording] = useState<{ noteId: string; schema: Editor['schema']; attachment?: Attachment; inserted?: boolean } | null>(null);
  const recordingRef = useRef(recording); recordingRef.current = recording;
  const audioRef = useRef<AudioRecorderHandle>(null);
  const [recordingHost, setRecordingHost] = useState<HTMLElement | null>(null);
  const finishRecording = () => audioRef.current?.finish() ?? Promise.resolve();
  useEffect(() => {
    if (recording && (selectedId !== recording.noteId || trash)) void finishRecording().catch(reportError);
  }, [selectedId, trash, recording]);
  const [wechatHelp, setWechatHelp] = useState(false);
  const [revisionView, setRevisionView] = useState<'sections' | 'reminders' | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let midnight: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const time = Date.now(); setNow(time);
      const next = new Date(time); next.setDate(next.getDate() + 1); next.setHours(0, 0, 0, 0);
      clearTimeout(midnight); midnight = setTimeout(refresh, next.getTime() - time);
    };
    refresh();
    const timer = setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); clearTimeout(midnight); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  const [toast, setToast] = useState<{ key: string; count?: number }>();
  const [markup, setMarkup] = useState<(DrawingSession & { noteId: string }) | null>(null);
  const markupRef = useRef(markup);
  const markupFlush = useRef<(() => void) | null>(null);
  const registerMarkupFlush = useCallback((flush: (() => void) | null) => { markupFlush.current = flush; }, []);
  markupRef.current = markup;
  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const notesRef = useRef(notes);
  const busyRef = useRef(false);
  const queue = useRef<SaveQueue>(null);
  if (!queue.current) queue.current = new SaveQueue((status, error) => {
    setStatus(status);
    if (error) setError(error);
    else if (status === 'saved') setError(current => current.startsWith("Your latest changes haven't saved.") ? '' : current);
  });
  notesRef.current = notes;
  busyRef.current = busy || attaching;

  const displayTitle = (note: Note) => !note.text.trim() ? t("New Note") : note.title;
  const reportError = (error: unknown) => setError(error instanceof Error ? error.message : String(error));
  useEffect(() => {
    if (desktop) void invoke('set_language', { locale }).catch(reportError);
  }, [locale]);
  useEffect(() => {
    window.__revisionNoteMenuChinese = nativeMenuChinese;
    if (desktop && /Mac/i.test(navigator.platform)) void invoke('install_note_context_menu').then(() => { window.__revisionNoteNativeMenu = true; }).catch(reportError);
  }, []);
  const selected = notes.find(note => note.id === selectedId) ?? null;
  const revisionStats = useMemo(() => new Map(notes.map(note => [note.id, revisionSummary(note, now)])), [notes, now]);
  const dueCount = [...revisionStats.values()].reduce((total, summary) => total + summary.total, 0);
  const selectedRevisionCounts = selected ? revisionStats.get(selected.id)! : { today: 0, overdue: 0, total: 0 };
  const activeCount = notes.filter(note => !note.deletedAt).length;
  const trashCount = notes.length - activeCount;
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return notes.filter(note => !!note.deletedAt === trash && (!query || `${note.title}\n${note.text}`.toLocaleLowerCase().includes(query)));
  }, [notes, search, trash]);
  const groups = useMemo(() => groupNotes(filtered, trash), [filtered, trash, locale, now]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      let result = await storage.list();
      if (!result.length) {
        const note = await storage.create();
        const { content, text } = createWelcome();
        const first = { ...note, title: t("A little space for your thoughts"), content, text };
        await storage.save(first);
        result = [first];
      }
      result.sort((a, b) => b.updatedAt - a.updatedAt);
      setNotes(result);
      setSelectedId(result.find(note => !note.deletedAt)?.id ?? null);
    } catch (error) { setLoadError(String(error)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(undefined), 3500);
    return () => clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (queue.current!.hasPending || busyRef.current || recordingRef.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', beforeUnload);
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let unlistenQuit: (() => void) | undefined;
    if (desktop) void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
      const window = getCurrentWindow();
      const cleanup = await window.onCloseRequested(async event => {
        event.preventDefault();
        if (busyRef.current) { setToast({ key: "Please wait for the current operation to finish." }); return; }
        try { markupFlush.current?.(); await finishRecording(); await queue.current!.flush(); await window.destroy(); }
        catch { /* Keep the window open so unsaved changes can be retried. */ }
      });
      if (disposed) cleanup(); else unlisten = cleanup;
    }).catch(reportError);
    if (desktop) void import('@tauri-apps/api/event').then(async ({ listen }) => {
      const cleanup = await listen('request-quit', async () => {
        if (busyRef.current) { setToast({ key: "Please wait for the current operation to finish." }); return; }
        try { markupFlush.current?.(); await finishRecording(); await queue.current!.flush(); await invoke('quit_application'); }
        catch { /* A failed save keeps the app open. */ }
      });
      if (disposed) cleanup(); else unlistenQuit = cleanup;
    }).catch(reportError);
    return () => { disposed = true; unlisten?.(); unlistenQuit?.(); window.removeEventListener('beforeunload', beforeUnload); };
  }, []);

  const createNote = useCallback(async () => {
    if (busyRef.current || loading || loadError) return;
    closeDrawing();
    setBusy(true);
    busyRef.current = true;
    try {
      await finishRecording();
      await queue.current!.flush();
      const note = await storage.create();
      setNotes(notes => [note, ...notes]);
      setTrash(false); setSearch(''); setSelectedId(note.id);
      setError('');
    } catch (error) { reportError(error); }
    finally { setBusy(false); busyRef.current = false; }
  }, [loading, loadError]);

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (['+', '=', '-', '0'].includes(event.key)) {
        event.preventDefault(); event.stopImmediatePropagation();
        adjustZoom(event.key === '0' ? 'reset' : event.key === '-' ? -10 : 10);
        return;
      }
      if (event.key.toLowerCase() === 'n') { event.preventDefault(); void createNote(); }
      if (event.key.toLowerCase() === 'f') { event.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); }
      if (event.key.toLowerCase() === 's') { event.preventDefault(); markupFlush.current?.(); void queue.current!.flush().catch(() => undefined); }
    };
    window.addEventListener('keydown', shortcuts, true);
    return () => window.removeEventListener('keydown', shortcuts, true);
  }, [createNote, adjustZoom]);

  const onChange = useCallback((id: string, content: JSONContent, text: string, metadataOnly = false) => {
    const previous = notesRef.current.find(note => note.id === id);
    if (!previous || previous.deletedAt) return;
    content = preserveCompletionDates(previous.content, content);
    const title = text.split('\n').map(line => line.trim()).find(Boolean)?.slice(0, 160) || t("New Note");
    const inkText = (content.attrs?.pageInk as Drawing | undefined)?.strokes.filter(stroke => stroke.tool === 'text').map(stroke => stroke.text ?? '').filter(Boolean).join('\n');
    const note = { ...previous, content, text: [text, inkText].filter(Boolean).join('\n'), title, updatedAt: metadataOnly ? previous.updatedAt : Date.now() };
    notesRef.current = notesRef.current.map(item => item.id === id ? note : item);
    setNotes(notesRef.current);
    queue.current!.enqueue(note);
  }, []);

  const saveSections = (noteId: string, sections: RevisionSection[], removedId?: string) => {
    const previous = notesRef.current.find(note => note.id === noteId);
    if (!previous || previous.deletedAt || busyRef.current) return;
    if (selectedId === noteId && editor && !editor.isDestroyed) { writeSections(editor, sections, removedId); return; }
    const content = preserveCompletionDates(previous.content, { ...previous.content, attrs: { ...previous.content.attrs, revisionSections: sections } });
    const note = { ...previous, content };
    notesRef.current = notesRef.current.map(item => item.id === noteId ? note : item);
    setNotes(notesRef.current); queue.current!.enqueue(note);
  };

  const onReady = useCallback((editor: Editor | null) => {
    liveEditor.current = editor; setEditor(editor);
    if (editor && editor.isEmpty) requestAnimationFrame(() => { if (!editor.isDestroyed) editor.chain().focus().setHeading({ level: 1 }).run(); });
  }, []);

  const handleFiles = async (files: File[], target: Editor) => {
    if (!selected || trash || busyRef.current) return;
    setAttaching(true); busyRef.current = true;
    setError('');
    try {
      for (const file of files) {
        const attachment = await storage.attach(selected.id, file);
        if (!target.isDestroyed) target.chain().focus().insertContent([{ type: 'attachment', attrs: attachment }, { type: 'paragraph' }]).run();
      }
      await queue.current!.flush();
      setToast({ key: files.length === 1 ? "Attachment added" : "{count} attachments added", count: files.length });
    } catch (error) { reportError(error); }
    finally { setAttaching(false); busyRef.current = false; }
  };

  const changeCollection = (deleted: boolean) => {
    if (busyRef.current) return;
    closeDrawing();
    dismissNoteMenu(); setTrash(deleted); setSearch('');
    setSelectedId([...notes].sort((a, b) => (deleted ? b.deletedAt! - a.deletedAt! : b.updatedAt - a.updatedAt)).find(note => !!note.deletedAt === deleted)?.id ?? null);
  };

  const chooseAttachments = async (photos = false) => {
    if (busyRef.current) return;
    closeDrawing();
    if (!desktop) { if (inputRef.current) { inputRef.current.accept = photos ? 'image/*,video/*' : ''; inputRef.current.click(); } return; }
    if (!selected || !editor || trash || busyRef.current) return;
    const target = editor;
    setAttaching(true); busyRef.current = true; setError('');
    try {
      const result = await (photos ? storage.pickPhotos(selected.id) : storage.pickAttachments(selected.id));
      for (const attachment of result.attachments) {
        if (!target.isDestroyed) target.chain().focus().insertContent([{ type: 'attachment', attrs: attachment }, { type: 'paragraph' }]).run();
      }
      await queue.current!.flush();
      if (result.errors.length) setError(result.errors.join('\n'));
      if (result.attachments.length) setToast({ key: result.attachments.length === 1 ? "{count} attachment added" : "{count} attachments added", count: result.attachments.length });
    } catch (error) { reportError(error); }
    finally { setAttaching(false); busyRef.current = false; }
  };

  const startRecording = () => {
    if (!editor || !selected || trash || busyRef.current) return;
    if (recordingRef.current) { if (recordingRef.current.noteId !== selected.id) setToast({ key: 'Please wait for the current operation to finish.' }); return; }
    closeDrawing(); setRecording({ noteId: selected.id, schema: editor.schema });
  };
  const closeRecording = () => { recordingRef.current = null; setRecording(null); };
  const attachRecording = async (file: File) => {
    const session = recordingRef.current;
    if (!session) return;
    if (!session.inserted) {
      const previous = notesRef.current.find(note => note.id === session.noteId);
      if (!previous || previous.deletedAt) throw new Error('This note no longer exists or is in Recently Deleted');
      const attachment = session.attachment ?? await storage.attach(session.noteId, file);
      session.attachment = attachment;
      const nodes: JSONContent[] = [{ type: 'attachment', attrs: attachment }, { type: 'paragraph' }];
      const target = liveEditor.current;
      if (target && !target.isDestroyed && target.view.dom.isConnected && target.view.dom.dataset.noteId === session.noteId) target.commands.insertContentAt(target.state.doc.content.size, nodes);
      else {
        // Use the latest text and metadata, never the snapshot from recording start.
        const latest = notesRef.current.find(note => note.id === session.noteId)!;
        const content = { ...latest.content, content: [...(latest.content.content ?? []), ...nodes] };
        const document = session.schema.nodeFromJSON(content);
        onChange(session.noteId, content, getText(document, { blockSeparator: '\n', textSerializers: getTextSerializersFromSchema(session.schema) }));
      }
      session.inserted = true;
    }
    await queue.current!.flush();
    setToast({ key: 'Attachment added' });
  };
  const shareNote = async (format: ExportFormat) => {
    if (!selected || !editor || editor.isDestroyed || busyRef.current) return;
    closeDrawing(); setBusy(true); busyRef.current = true; setError('');
    try {
      await finishRecording();
      await queue.current!.flush();
      const note = notesRef.current.find(note => note.id === selected.id)!;
      const exported = await buildNoteExport(note, format, editor);
      const result = await storage.exportNote(exported);
      if (result.status === 'clipboard' || result.status === 'manual') setWechatHelp(true);
      else if (result.status !== 'cancelled') setToast({ key: result.status === 'compose' ? 'PDF ready in WeChat. Choose a recipient to send it.' : 'Note exported' });
    } catch (error) { reportError(error); }
    finally { setBusy(false); busyRef.current = false; }
  };

  const toggleDeleted = async (id: string) => {
    if (busyRef.current || !notesRef.current.some(note => note.id === id)) return;
    dismissNoteMenu(); closeDrawing();
    setBusy(true); busyRef.current = true;
    try {
      if (recordingRef.current?.noteId === id) await finishRecording();
      await queue.current!.flush();
      const current = notesRef.current.find(note => note.id === id)!;
      const deleted = !current.deletedAt;
      const changed = await storage.setDeleted(current, deleted);
      const result = notesRef.current.map(note => note.id === id ? changed : note);
      notesRef.current = result; setNotes(result);
      if (selectedId === id) setSelectedId(result.filter(note => !!note.deletedAt === trash && `${note.title}\n${note.text}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).sort((a, b) => trash ? b.deletedAt! - a.deletedAt! : b.updatedAt - a.updatedAt)[0]?.id ?? null);
      setToast({ key: deleted ? "Note moved to Recently Deleted" : "Note restored to Notes" });
    } catch (error) { reportError(error); }
    finally { setBusy(false); busyRef.current = false; }
  };

  const searchNotes = (query: string) => {
    closeDrawing();
    setSearch(query);
    const matches = notes.filter(note => !!note.deletedAt === trash && `${note.title}\n${note.text}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a, b) => b.updatedAt - a.updatedAt);
    if (!matches.some(note => note.id === selectedId)) setSelectedId(matches[0]?.id ?? null);
  };

  const openDrawing = (session: DrawingSession) => {
    setRevisionView(null);
    if (!selected || busyRef.current) return;
    markupFlush.current?.();
    if (session.page || !session.drawing.background) {
      setMarkup({ editor: session.editor, id: `page-${selected.id}`, drawing: preparePageInk(session.editor), readOnly: session.readOnly, page: true, noteId: selected.id });
    } else setMarkup({ ...session, noteId: selected.id });
  };

  const startMarkup = () => {
    if (markupRef.current) {
      const session = markupRef.current;
      closeDrawing();
      if (!session.readOnly) session.editor.commands.focus('end', { scrollIntoView: false });
      return;
    }
    if (!selected || !editor || busyRef.current) return;
    openDrawing({ editor, id: `page-${selected.id}`, drawing: (editor.state.doc.attrs.pageInk as Drawing | null) ?? createDrawing(), readOnly: trash, page: true });
  };

  const saveDrawing = (drawing: Drawing) => {
    const session = markupRef.current;
    if (!session || session.readOnly || session.editor.isDestroyed) return;
    if (session.page) {
      session.editor.commands.command(({ tr }) => { tr.setDocAttribute('pageInk', drawing).setMeta('addToHistory', false); return true; });
      return;
    }
    let inserted = false;
    session.editor.commands.command(({ tr, state }) => {
      let found = false;
      tr.doc.descendants((node, position) => {
        if (node.type.name === 'drawing' && node.attrs.id === session.id) {
          tr.setNodeMarkup(position, undefined, { ...node.attrs, document: drawing }); found = true;
          return false;
        }
      });
      if (!found && session.draft && drawing.strokes.length) {
        tr.insert(tr.doc.content.size, state.schema.nodes.drawing.create({ id: session.id, document: drawing }));
        found = true; inserted = true;
      }
      return found;
    });
    if (inserted) setMarkup(current => current?.id === session.id ? { ...current, draft: false } : current);
  };

  function closeDrawing() {
    markupFlush.current?.();
    markupRef.current = null;
    setMarkup(null);
    void queue.current!.flush().catch(() => undefined);
  }

  const searchControl = <div className="search-field">
    <Search size={16} strokeWidth={1.9} />
    <input ref={searchRef} type="search" aria-label={t("Search notes")} placeholder={t("Search")} value={search} disabled={busy || attaching || loading} onChange={event => searchNotes(event.target.value)} />
    {search ? <button className="search-clear" aria-label={t("Clear search")} onClick={() => searchNotes('')}><X size={13} /></button> : <kbd>⌘ F</kbd>}
  </div>;

  return <DrawingContext.Provider value={{ open: openDrawing, readOnly: trash || busy || attaching, activeId: markup?.id, pageActive: markup?.page, migratedIds: (selected?.content.attrs?.pageInk as Drawing | undefined)?.legacyIds }}><div data-save-state={status} data-app-zoom={zoom} style={{ '--sidebar-width': `${sidebar.width}px`, '--app-font-scale': zoom / 100 } as CSSProperties} className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''} ${desktop ? 'desktop' : 'browser'} ${desktop && /Mac/i.test(navigator.platform) ? 'macos' : ''}`}>
    <div className="window-titlebar" data-tauri-drag-region />
    <aside className="sidebar" aria-label={t("Notes sidebar")}>
      <header className="sidebar-header" data-tauri-drag-region>
        <button className="icon-button sidebar-toggle" aria-label={t("Hide sidebar")} title={t("Hide sidebar")} onClick={() => setCollapsed(true)}><PanelLeft size={22} strokeWidth={1.6} /></button>
        <div className="sidebar-heading"><h1 title={trash ? t("Recently Deleted") : t("Notes")}>{trash ? t("Recently Deleted") : t("Notes")}</h1></div>
        <span className="sidebar-count" aria-label={search ? countText("{count} result", "{count} results", filtered.length) : countText("{count} note", "{count} notes", trash ? trashCount : activeCount)}>{search ? filtered.length : trash ? trashCount : activeCount}</span>
      </header>
      <div className="notes-list" aria-label={t("Notes list")}>
        {loading ? <div className="list-empty"><LoaderCircle className="spin" size={20} />{t("Opening your notes…")}</div> : groups.length ? groups.map(([group, items]) => <section className="note-group" key={group}>
          <h2>{group}</h2>
          {items.map(note => <button key={note.id} className={`note-card ${selectedId === note.id ? 'selected' : ''} ${revisionStats.get(note.id)?.total ? 'has-revision-status' : ''}`} aria-current={selectedId === note.id ? 'true' : undefined} aria-label={t("Open note: {name}", { name: displayTitle(note) })} disabled={busy || attaching} onClick={() => { dismissNoteMenu(); closeDrawing(); setSelectedId(note.id); }} onContextMenu={event => {
            event.preventDefault(); if (busyRef.current) return;
            setNoteMenu({ id: note.id, x: event.clientX, y: event.clientY, invoker: event.currentTarget });
          }} onKeyDown={event => {
            if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
            event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect();
            setNoteMenu({ id: note.id, x: rect.left + 20, y: rect.bottom - 10, invoker: event.currentTarget });
          }}>
            <strong>{displayTitle(note)}</strong>
            {!!revisionStats.get(note.id)?.total && <span role="img" aria-label={t("{today} sections due today, {overdue} overdue", revisionStats.get(note.id)!)} title={t("{today} sections due today, {overdue} overdue", revisionStats.get(note.id)!)} className={`note-revision-dot revision-${revisionStats.get(note.id)!.overdue ? 'overdue' : 'today'}`} />}
            <span className="note-preview"><time>{shortDate(trash ? note.deletedAt! : note.updatedAt)}</time><span>{notePreview(note)}</span></span>
          </button>)}
        </section>) : <div className="list-empty"><FileText size={24} strokeWidth={1.3} /><strong>{search ? t("No matching notes") : trash ? t("Nothing here") : t("A fresh start")}</strong><span>{search ? t("Try another word or phrase.") : trash ? t("Deleted notes appear here.") : t("Create your first note.")}</span></div>}
      </div>
      <footer className="sidebar-footer">
        <SidebarAppearance theme={appearance.theme} dark={appearance.dark} trash={trash} trashCount={trashCount} disabled={busy || attaching || loading} onTheme={appearance.setTheme} onDark={appearance.setDark} onTrash={() => changeCollection(!trash)} />
        {status === 'error' && <span className="storage-status" role="status"><AlertCircle size={11} />{t("Not saved")}</span>}
        <button className="collection-button reminders-collection" aria-label={dueCount ? t("Revision reminders: {count} due", { count: dueCount }) : t("Revision reminders")} disabled={busy || attaching || loading} onClick={() => { closeDrawing(); setRevisionView('reminders'); setNow(Date.now()); }}><Bell size={15} /><span>{t("Revision reminders")}</span><span className="revision-section-total">{dueCount}</span></button>
      </footer>
    </aside>
    {!collapsed && <SidebarResizer width={sidebar.width} min={sidebar.min} max={sidebar.max} onResize={sidebar.setWidth} onReset={sidebar.reset} onStart={() => { markupFlush.current?.(); dismissNoteMenu(); }} />}
    <main className="workspace">
      {collapsed && <button className="icon-button show-sidebar" aria-label={t("Show sidebar")} onClick={() => setCollapsed(false)}><PanelLeft size={22} strokeWidth={1.6} /></button>}
      <Toolbar editor={editor} disabled={busy || attaching || loading || !!loadError} readOnly={trash} markupActive={!!markup} hasInk={!!selected?.content.attrs?.pageInk} onNew={() => void createNote()} onAttach={() => void chooseAttachments()} onPhotos={() => void chooseAttachments(true)} onRecord={startRecording} onShare={format => void shareNote(format)} onMarkup={startMarkup} onRevisions={() => { closeDrawing(); setRevisionView(view => view === 'sections' ? null : 'sections'); }} revisionsActive={revisionView === 'sections'} revisionCounts={selectedRevisionCounts} search={searchControl} />
      <div className="editor-with-revisions">
      {loadError ? <div className="workspace-empty"><AlertCircle size={32} /><h2>{t("Couldn’t open your notes")}</h2><p>{errorText(loadError)}</p><button className="primary-button" onClick={() => void load()}>{t("Try again")}</button></div> : selected ? <NoteEditor key={`${selected.id}-${trash}`} note={selected} zoom={zoom} now={now} readOnly={trash} disabled={busy} markupActive={!!markup} onRecordingHost={setRecordingHost} onChange={onChange} onReady={onReady} onFiles={(files, editor) => { closeDrawing(); void handleFiles(files, editor); }} /> : <div className="workspace-empty">
        {loading ? <LoaderCircle size={28} className="spin" /> : <><div className="empty-note-icon"><SquarePen size={36} strokeWidth={1.2} /></div><h2>{search ? t("No notes found") : trash ? t("Nothing to recover") : t("Room for a new thought")}</h2><p>{search ? t("No notes match “{query}”.", { query: search }) : trash ? t("Your deleted notes will stay here until you restore them.") : t("Start a note. See where it takes you.")}</p>{!trash && !search && <button className="primary-button" onClick={() => void createNote()}>{t("Create a note")} <span>⌘ N</span></button>}</>}
      </div>}
      {revisionView && <RevisionPanel notes={notes} note={selected} editor={editor} view={revisionView} disabled={busy || attaching || loading} now={now} onClose={() => setRevisionView(null)} onOpen={id => { closeDrawing(); setTrash(false); setSearch(''); setSelectedId(id); }} onSave={saveSections} />}
      </div>
      {markup && <DrawingEditor key={markup.id} editor={markup.editor} drawingId={markup.id} draft={!!markup.draft} page={!!markup.page} initial={markup.drawing} readOnly={markup.readOnly} onChange={saveDrawing} onClose={closeDrawing} onExportBusy={setBusy} registerFlush={registerMarkupFlush} />}
    </main>
    <input type="file" ref={inputRef} className="file-input" aria-label={t("Choose attachments")} multiple onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length && editor) void handleFiles(files, editor); }} />
    {recording && <AudioRecorder ref={audioRef} host={selectedId === recording.noteId && !trash ? recordingHost : null} onClose={closeRecording} onAttach={attachRecording} />}
    {wechatHelp && <div className="modal-backdrop"><section className="audio-recorder" role="dialog" aria-modal="true" aria-label={t('Send PDF to WeChat')}><h2>{t('PDF is ready')}</h2><p>{desktop ? t('The PDF file is copied. In WeChat, choose a chat, press ⌘V, then send the file.') : t('The PDF was downloaded. Open WeChat, choose a chat, and attach the PDF to send it.')}</p><button autoFocus className="primary-button" onClick={() => setWechatHelp(false)}>{t('Done')}</button></section></div>}
    {noteMenu && <NoteContextMenu target={noteMenu} deleted={trash} onClose={dismissNoteMenu} onAction={() => void toggleDeleted(noteMenu.id)} />}
    {error && <div className="error-banner" role="alert"><AlertCircle size={17} /><span>{errorText(error)}</span>{status === 'error' && <button onClick={() => void queue.current!.flush().then(() => setError('')).catch(() => undefined)}>{t("Retry save")}</button>}<button className="icon-button" aria-label={t("Dismiss error")} onClick={() => setError('')}><X size={15} /></button></div>}
    {toast && <div className="toast" role="status"><Check size={15} />{t(toast.key, toast.count === undefined ? {} : { count: toast.count })}</div>}
  </div></DrawingContext.Provider>;
}
