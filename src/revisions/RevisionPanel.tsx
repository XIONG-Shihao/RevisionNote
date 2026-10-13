import { t, useI18n, countText, errorText } from '../i18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Editor } from '@tiptap/react';
import type { SelectionBookmark } from '@tiptap/pm/state';
import { Bell, BookmarkPlus, Check, ChevronRight, Clock3, Pencil, Trash2, X } from 'lucide-react';
import type { Note } from '../types';
import { createSection, focusSection, selectedBlocks } from './RevisionSections';
import { displayDate, dueAt, linkedContent, localInput, parseIntervals, reminders, reminderUrgency, sectionUrgency, revisionSummary, sectionsOf, type RevisionSection } from './model';

interface Props {
  notes: Note[];
  note: Note | null;
  editor: Editor | null;
  view: 'sections' | 'reminders';
  disabled: boolean;
  onView: (view: 'sections' | 'reminders') => void;
  onClose: () => void;
  onOpen: (noteId: string) => void;
  onSave: (noteId: string, sections: RevisionSection[], removedId?: string) => void;
  now: number;
}
export function RevisionPanel({ notes, note, editor, view, disabled, onView, onClose, onOpen, onSave, now }: Props) {
  useI18n();
  const [editing, setEditing] = useState<RevisionSection | 'new' | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [finished, setFinished] = useState('');
  const [intervals, setIntervals] = useState('3, 7');
  const [formError, setFormError] = useState('');
  const [focusId, setFocusId] = useState<string | null>(null);
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [, render] = useState(0);
  const bookmark = useRef<SelectionBookmark | null>(null);
  useEffect(() => {
    if (!editor) return;
    const listener = ({ transaction }: { transaction: import('@tiptap/pm/state').Transaction }) => {
      if (bookmark.current) bookmark.current = bookmark.current.map(transaction.mapping);
      render(value => value + 1);
    };
    editor.on('transaction', listener);
    return () => { editor.off('transaction', listener); if (!editor.isDestroyed) focusSection(editor, null); };
  }, [editor]);
  useEffect(() => { setEditing(null); bookmark.current = null; }, [note?.id, view]);
  useEffect(() => { if (editor && focusId && view === 'sections') focusSection(editor, focusId); }, [editor, focusId, view]);
  const jump = (id: string) => { setFocusId(id); if (editor) focusSection(editor, id); };
  const sections = note ? sectionsOf(note.content) : [];
  const selected = editor ? selectedBlocks(editor.state.doc, editor.state.selection.from, editor.state.selection.to).length : 0;
  const canWrite = !!note && !note.deletedAt && !!editor && !disabled;
  const start = (section?: RevisionSection) => {
    bookmark.current = section ? null : editor!.state.selection.getBookmark();
    setEditing(section ?? 'new'); setFormError('');
    setName(section?.name ?? ''); setDescription(section?.description ?? '');
    setFinished(localInput(section?.finishedAt ?? Date.now())); setIntervals(section?.intervals.join(', ') ?? '3, 7');
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canWrite || !editing) return;
    const days = parseIntervals(intervals);
    if (!name.trim()) { setFormError(t("Give this section a name.")); return; }
    if (!days) { setFormError(t("Enter days from 1 to 3650, separated by commas.")); return; }
    if (editing === 'new') {
      const finishedAt = new Date(finished).getTime();
      if (!Number.isFinite(finishedAt) || finishedAt > Date.now()) { setFormError(t("Choose a first completion date at or before now.")); return; }
      const section: RevisionSection = { id: crypto.randomUUID(), name: name.trim(), description: description.trim(), finishedAt, createdAt: Date.now(), intervals: days, reviewed: {} };
      if (!bookmark.current || !createSection(editor!, bookmark.current, section)) { setFormError(t("Select the paragraphs you want to revise, then try again.")); return; }
      setFocusId(section.id);
    } else {
      onSave(note!.id, sections.map(section => section.id === editing.id ? { ...section, name: name.trim(), description: description.trim(), intervals: days } : section));
    }
    setEditing(null); bookmark.current = null;
  };
  const review = (target: Note, section: RevisionSection, days: number, complete: boolean) => {
    const reviewed = { ...section.reviewed };
    if (complete) reviewed[String(days)] = Date.now(); else delete reviewed[String(days)];
    onSave(target.id, sectionsOf(target.content).map(item => item.id === section.id ? { ...item, reviewed } : item));
  };
  const pending = reminders(notes);
  const due = pending.filter(item => reminderUrgency(item.due, now) !== 'upcoming');
  const dueSections = notes.reduce((total, item) => total + revisionSummary(item, now).total, 0);
  const completeSection = (target: Note, section: RevisionSection) => {
    const reviewed = { ...section.reviewed };
    for (const days of section.intervals) if (!reviewed[String(days)] && reminderUrgency(dueAt(section, days), now) !== 'upcoming') reviewed[String(days)] = Date.now();
    onSave(target.id, sectionsOf(target.content).map(item => item.id === section.id ? { ...item, reviewed } : item));
  };
  const list = showUpcoming ? pending : due;
  return <aside className="revision-panel" aria-label={t("Revision panel")}>
    <header className="revision-heading"><div><Bell size={17} /><h2>{t("Revision")}</h2></div><button className="icon-button" aria-label={t("Close revision panel")} onClick={onClose}><X size={17} /></button></header>
    <div className="revision-tabs"><button aria-pressed={view === 'sections'} onClick={() => onView('sections')}>{t("This note")}</button><button aria-pressed={view === 'reminders'} onClick={() => onView('reminders')}>{t("Reminders")} {dueSections > 0 && <span>{dueSections}</span>}</button></div>
    <div className="revision-scroll">
      {view === 'sections' ? <>
        <div className="revision-intro"><h3>{t("Finish once. Remember later.")}</h3><p>{t("Select text to include its whole paragraphs. Each section keeps its own first completion date.")}</p></div>
        {!editing && <button className="section-create" disabled={!canWrite || !selected} onMouseDown={event => event.preventDefault()} onClick={() => start()}><BookmarkPlus size={17} />{t("Create section")} {selected > 0 && <span>{t("{count} selected", { count: selected })}</span>}</button>}
        {!editing && !selected && canWrite && <p className="revision-hint">{t("Select paragraphs in the note to get started.")}</p>}
        {editing && <form className="section-form" onSubmit={submit}>
          <h3>{editing === 'new' ? t("New revision section") : t("Edit section")}</h3>
          <label>{t("Section name")}<input aria-label={t("Section name")} autoFocus maxLength={160} value={name} onChange={event => setName(event.target.value)} required /></label>
          <label>{t("Description")} <span>{t("(optional)")}</span><textarea aria-label={t("Section description")} maxLength={2000} rows={3} value={description} onChange={event => setDescription(event.target.value)} /></label>
          {editing === 'new' ? <label>{t("First completed")}<input type="datetime-local" aria-label={t("First completed")} value={finished} max={localInput(Date.now())} onChange={event => setFinished(event.target.value)} required /><small>{t("This date is fixed after creation. Editing the note will not reset it.")}</small></label> : <div className="fixed-completion"><Clock3 size={14} />{t("First completed {date}", { date: displayDate(editing.finishedAt) })}<small>{t("This date stays fixed.")}</small></div>}
          <label>{t("Remind me after (days)")}<input aria-label={t("Reminder intervals")} value={intervals} onChange={event => setIntervals(event.target.value)} placeholder="3, 7" required /><small>{t("For example, 3, 7 means two reviews, both measured from first completion.")}</small></label>
          {formError && <p className="revision-error" role="alert">{errorText(formError)}</p>}
          <div className="section-form-actions"><button type="button" onClick={() => { setEditing(null); bookmark.current = null; }}>{t("Cancel")}</button><button type="submit" disabled={!canWrite}>{editing === 'new' ? t("Create section") : t("Save section")}</button></div>
        </form>}
        <div className="section-count">{countText("{count} SECTION", "{count} SECTIONS", sections.length)}</div>
        {sections.map(section => {
          const content = linkedContent(note!.content, section.id);
          const expanded = focusId === section.id;
          return <article className={`revision-card ${expanded ? 'is-focused' : ''}`} key={section.id} aria-label={t("Section: {name}", { name: section.name })} onClick={event => { if (!(event.target as HTMLElement).closest('button,input,textarea,a')) jump(section.id); }}>
            <div className="section-title"><button className="section-disclosure" aria-label={expanded ? t("Collapse section: {name}", { name: section.name }) : t("Expand section: {name}", { name: section.name })} aria-expanded={expanded} onClick={() => { setFocusId(expanded ? null : section.id); if (expanded && editor) focusSection(editor, null); }}><ChevronRight size={14} className={expanded ? 'rotated' : ''} /></button><button className="section-jump" title={t("Jump to section: {name}", { name: section.name })} aria-expanded={expanded} onClick={() => jump(section.id)}><strong>{section.name}</strong></button></div>
            <p className="section-completed">{t("First completed {date}", { date: displayDate(section.finishedAt) })}</p>
            {!content.length && <span className="content-removed">{t("Content removed")}</span>}
            {expanded && <>
              {section.description && <p className="section-description">{section.description}</p>}
              {content.length > 0 && <p className="section-excerpt">{content.join(' · ').slice(0, 220)}</p>}
              <div className="section-schedule">{section.intervals.map(days => {
                const reviewed = section.reviewed[String(days)];
                const state = reminderUrgency(dueAt(section, days), now);
                const active = !reviewed && state !== 'upcoming';
                return <label className={`review-row ${active ? `is-due revision-${state}` : ''}`} key={days}><input type="checkbox" aria-label={t("Review {name} after {days} days", { name: section.name, days })} disabled={!canWrite} checked={!!reviewed} onChange={event => review(note!, section, days, event.target.checked)} /><span><strong>{t("{days}-day review", { days })} {reviewed ? <Check size={12} /> : active ? <span className="due-label">{state === 'today' ? t("Due today") : t("Overdue")}</span> : null}</strong><time>{reviewed ? t("Reviewed {date}", { date: displayDate(reviewed) }) : displayDate(dueAt(section, days))}</time></span></label>;
              })}</div>
              {canWrite && sectionUrgency(section, now) !== 'upcoming' && <button className="review-complete section-review-complete" onClick={() => completeSection(note!, section)}><Check size={14} />{t("Complete section review")}</button>}
              {canWrite && <div className="section-actions"><button aria-label={t("Edit section: {name}", { name: section.name })} onClick={() => start(section)}><Pencil size={13} />{t("Edit")}</button><button aria-label={t("Delete section: {name}", { name: section.name })} onClick={() => { onSave(note!.id, sections.filter(item => item.id !== section.id), section.id); if (editor) focusSection(editor, null); setFocusId(null); }}><Trash2 size={13} />{t("Delete section")}</button></div>}
            </>}
          </article>;
        })}
        {!sections.length && !editing && <div className="revision-empty"><BookmarkPlus size={27} /><strong>{t("No sections yet")}</strong><p>{t("Five paragraphs finished today can be one section. Tomorrow’s paragraphs can be another.")}</p></div>}
      </> : <>
        <div className="revision-intro"><h3>{dueSections ? countText("{count} section due", "{count} sections due", dueSections) : t("You’re up to date")}</h3><p>{t("Dates stay anchored to first completion. Reminders appear here while the app is open and when you return.")}</p></div>
        <div className="reminder-filter"><button aria-pressed={!showUpcoming} onClick={() => setShowUpcoming(false)}>{t("Due")}</button><button aria-pressed={showUpcoming} onClick={() => setShowUpcoming(true)}>{t("All scheduled")}</button></div>
        {list.map(({ note: target, section, days, due: date }) => <article className="revision-card reminder-card" key={`${target.id}-${section.id}-${days}`}>
          <button className="reminder-open" onClick={() => { onOpen(target.id); onView('sections'); setFocusId(section.id); }}><strong>{section.name}</strong><span>{target.title}</span></button>
          {!linkedContent(target.content, section.id).length && <span className="content-removed">{t("Content removed")}</span>}
          <div className="reminder-when"><span className={reminderUrgency(date, now) !== 'upcoming' ? `is-due revision-${reminderUrgency(date, now)}` : ''}>{t("{days}-day review", { days })} · {reminderUrgency(date, now) === 'overdue' ? t("Overdue") : reminderUrgency(date, now) === 'today' ? t("Due today") : t("Upcoming")}</span><time>{displayDate(date)}</time></div>
          <button className="review-complete" disabled={disabled} onClick={() => review(target, section, days, true)}><Check size={14} />{t("Mark reviewed")}</button>
        </article>)}
        {!list.length && <div className="revision-empty"><Check size={28} /><strong>{showUpcoming ? t("No scheduled reviews") : t("No reviews due")}</strong><p>{showUpcoming ? t("Create a section in a note to set its reminders.") : t("Your upcoming reviews will appear when their dates arrive.")}</p></div>}
      </>}
    </div>
  </aside>;
}
