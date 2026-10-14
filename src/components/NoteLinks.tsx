import { useLayoutEffect, useRef, useState, useEffect } from 'react';
import type { Editor } from '@tiptap/react';
import { Link, ExternalLink, Unlink, X } from 'lucide-react';
import { t, useI18n, errorText } from '../i18n';
import { storage } from '../storage';

export interface LinkTarget { x: number; y: number; from: number; to: number; href: string; selectionFrom?: number; selectionTo?: number; dialog?: boolean }
export function normalizeLink(value: string): string | null {
  const raw = value.trim();
  if (!raw || /\s/.test(raw)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) return null;
    if (['http:', 'https:'].includes(url.protocol) ? !url.hostname : !url.pathname) return null;
    return url.href;
  } catch { return null; }
}
export function NoteLinks({ editor, target, onClose }: { editor: Editor; target: LinkTarget; onClose: () => void }) {
  const locale = useI18n();
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: target.x, y: target.y });
  const [dialog, setDialog] = useState(!!target.dialog), [url, setUrl] = useState(target.href), [label, setLabel] = useState(''), [error, setError] = useState('');
  const initialLocale = useRef(locale);
  useEffect(() => { if (locale !== initialLocale.current) onClose(); }, [locale, onClose]);
  useLayoutEffect(() => {
    if (dialog) return;
    const box = menu.current!.getBoundingClientRect();
    setPosition({ x: Math.max(8, Math.min(target.x, innerWidth - box.width - 8)), y: Math.max(8, Math.min(target.y, innerHeight - box.height - 8)) });
    menu.current!.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) onClose(); };
    const dismiss = () => onClose();
    document.addEventListener('pointerdown', outside); window.addEventListener('resize', dismiss); document.addEventListener('scroll', dismiss, true);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', dismiss); document.removeEventListener('scroll', dismiss, true); };
  }, [dialog, target, onClose]);
  const restore = () => editor.chain().setTextSelection({ from: target.from, to: target.to });
  const restoreEditing = () => editor.chain().setTextSelection({ from: target.selectionFrom ?? target.from, to: target.selectionTo ?? target.to });
  const cancel = () => { onClose(); if (!editor.isDestroyed) { restore().run(); editor.view.focus(); } };
  const save = () => {
    const href = normalizeLink(url);
    if (!href) { setError(t('Enter a valid web, email, or telephone link.')); return; }
    if (target.from === target.to) restore().insertContent({ type: 'text', text: label.trim() || href, marks: [{ type: 'link', attrs: { href } }] }).unsetMark('link').run();
    else restore().setLink({ href }).run();
    onClose(); editor.view.focus();
  };
  if (dialog) return <div className="modal-backdrop"><form className="link-dialog" role="dialog" aria-modal="true" aria-label={target.href ? t('Edit link') : t('Insert link')} onSubmit={event => { event.preventDefault(); save(); }} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); cancel(); } }}>
    <header><h2>{target.href ? t('Edit link') : t('Insert link')}</h2><button type="button" className="icon-button" aria-label={t('Cancel')} onClick={cancel}><X size={18} /></button></header>
    <label>{t('Link address')}<input autoFocus value={url} placeholder={t('Link address')} aria-label={t('Link address')} onChange={event => { setUrl(event.target.value); setError(''); }} /></label>
    {target.from === target.to && <label>{t('Text to display')}<input value={label} aria-label={t('Text to display')} onChange={event => setLabel(event.target.value)} /></label>}
    {error && <p role="alert">{error}</p>}
    <footer>{target.href && <button type="button" className="remove-link-button" onClick={() => { restore().unsetLink().run(); onClose(); editor.view.focus(); }}><Unlink size={14} />{t('Remove link')}</button>}<button type="button" onClick={cancel}>{t('Cancel')}</button><button className="primary-button" type="submit">{t('Save link')}</button></footer>
  </form></div>;
  return <div ref={menu} role="menu" aria-label={t('Text actions')} className="note-context-menu text-context-menu" style={{ left: position.x, top: position.y }} onContextMenu={event => event.preventDefault()} onKeyDown={event => {
    if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); cancel(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); const buttons = Array.from(menu.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
    }
  }}>
    <button role="menuitem" disabled={!editor.can().undo()} onClick={() => { editor.commands.undo(); onClose(); editor.view.focus(); }}>{t('Undo')}</button>
    <button role="menuitem" disabled={!editor.can().redo()} onClick={() => { editor.commands.redo(); onClose(); editor.view.focus(); }}>{t('Redo')}</button>
    <div className="menu-separator" />
    {(['Cut', 'Copy'] as const).map(action => <button key={action} role="menuitem" disabled={(target.selectionFrom ?? target.from) === (target.selectionTo ?? target.to)} onClick={() => {
      restoreEditing().run(); editor.view.focus(); document.execCommand(action.toLowerCase()); onClose();
    }}>{t(action)}</button>)}
    <button role="menuitem" onClick={() => {
      restoreEditing().run(); editor.view.focus();
      void navigator.clipboard.readText().then(text => { if (text) editor.view.pasteText(text); onClose(); editor.view.focus(); }).catch(() => setError(t('Use ⌘V / Ctrl+V to paste from the clipboard.')));
    }}>{t('Paste')}</button>
    <button role="menuitem" onClick={() => { editor.commands.selectAll(); onClose(); editor.view.focus(); }}>{t('Select all')}</button>
    <div className="menu-separator" />
    <button role="menuitem" onClick={() => setDialog(true)}><Link size={16} />{target.href ? t('Edit link') : t('Insert link')}</button>
    {target.href && <><button role="menuitem" onClick={() => { void storage.openLink(target.href).catch(failure => setError(errorText(failure))); }}><ExternalLink size={16} />{t('Open link')}</button></>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
