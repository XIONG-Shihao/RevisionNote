import { useEffect, useRef, useState } from 'react';
import { Palette, Check, Moon, Sun, Trash2 } from 'lucide-react';
import { setLocale, t, useI18n } from '../i18n';
import { paperThemes, type PaperTheme } from '../appearance';

interface Props {
  theme: PaperTheme; dark: boolean; trash: boolean; trashCount: number; disabled: boolean;
  onTheme: (theme: PaperTheme) => void; onDark: (dark: boolean) => void; onTrash: () => void;
}
export function SidebarAppearance({ theme, dark, trash, trashCount, disabled, onTheme, onDark, onTrash }: Props) {
  const locale = useI18n();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    container.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const outside = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
      if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
        const items = [...container.current!.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
        const current = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        event.preventDefault(); items[next]?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    const target = container.current; target?.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); target?.removeEventListener('keydown', key); };
  }, [open]);
  const current = paperThemes.find(item => item.id === theme)!;
  return <div className="sidebar-appearance" ref={container}>
    {open && <div className="theme-menu" role="menu" aria-label={t("Paper theme")}>
      {paperThemes.map(item => <button key={item.id} role="menuitemradio" aria-checked={theme === item.id} onClick={() => { onTheme(item.id); setOpen(false); trigger.current?.focus(); }}>
        <i style={{ background: item.paper, borderColor: item.accent }} /><span>{t(item.name)}</span>{theme === item.id && <Check size={14} />}
      </button>)}
    </div>}
    <div className="sidebar-utility-row" role="group" aria-label={t("Sidebar controls")}>
      <button className="utility-button language-button" aria-label={t("Language")} title={locale === 'zh-CN' ? t("Switch to English") : t("Switch to Chinese")} onClick={() => setLocale(locale === 'zh-CN' ? 'en' : 'zh-CN')}><span>{locale === 'zh-CN' ? 'EN' : '中'}</span></button>
      <button className={`utility-button ${trash ? 'active' : ''}`} aria-label={trash ? t("Back to Notes") : t("Recently Deleted")} title={trash ? t("Back to Notes") : t("Recently Deleted")} aria-pressed={trash} disabled={disabled} onClick={onTrash}><Trash2 size={18} />{!trash && trashCount > 0 && <span className="utility-badge">{trashCount}</span>}</button>
      <button ref={trigger} className={`utility-button paper-theme-button ${open ? 'active' : ''}`} aria-label={t("Paper theme")} title={t("Paper theme: {name}", { name: t(current.name) })} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}><Palette size={19} /></button>
      <button className="utility-button" aria-label={dark ? t("Switch to light mode") : t("Switch to dark mode")} title={dark ? t("Switch to light mode") : t("Switch to dark mode")} aria-pressed={dark} onClick={() => onDark(!dark)}>{dark ? <Sun size={19} /> : <Moon size={18} />}</button>
    </div>
  </div>;
}
