import { useLayoutEffect, useRef, useState } from 'react';
import { t } from '../i18n';

export interface NoteMenuTarget { id: string; x: number; y: number; invoker: HTMLElement }
export function NoteContextMenu({ target, deleted, onClose, onAction }: { target: NoteMenuTarget; deleted: boolean; onClose: () => void; onAction: () => void }) {
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: target.x, y: target.y });
  useLayoutEffect(() => {
    const box = menu.current!.getBoundingClientRect();
    setPosition({ x: Math.max(8, Math.min(target.x, innerWidth - box.width - 8)), y: Math.max(8, Math.min(target.y, innerHeight - box.height - 8)) });
    menu.current?.querySelector('button')?.focus();
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) onClose(); };
    const dismiss = () => onClose();
    document.addEventListener('pointerdown', outside); window.addEventListener('resize', dismiss); document.addEventListener('scroll', dismiss, true);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', dismiss); document.removeEventListener('scroll', dismiss, true); };
  }, [target, onClose]);
  return <div ref={menu} role="menu" aria-label={t("Note actions")} className="note-context-menu" style={{ left: position.x, top: position.y }} onContextMenu={event => event.preventDefault()} onKeyDown={event => {
    if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); onClose(); target.invoker.focus(); }
  }}><button role="menuitem" className={deleted ? '' : 'danger-text'} onClick={onAction}>{deleted ? t("Restore note") : t("Delete note")}</button></div>;
}
