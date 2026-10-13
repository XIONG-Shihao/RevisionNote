import { t, useI18n, getLocale } from '../i18n';
import { useRef, useState, useEffect, type Dispatch, type SetStateAction, type PointerEvent } from 'react';
import { Check, ChevronDown, SquareDashed, RectangleHorizontal, ArrowUpRight, Minus, Square, Circle, MessageSquare, Star, Hexagon, X, Bold, Italic, Underline, Strikethrough, AlignLeft, AlignCenter, AlignRight, AlignJustify, Pipette, Plus, SlidersHorizontal } from 'lucide-react';
import { colorGrid, colorStrip, hexToHsv, hsvToHex } from './color';
import { defaultTextStyle, type Brush, type Shape, type Stroke, type TextStyle } from './model';

export type PaletteMenu = 'tool' | 'color' | 'add' | 'selection' | 'textColor' | 'textStyle' | 'colorPanel' | null;
export const brushes: Brush[] = ['pen', 'monoline', 'marker', 'pencil', 'crayon', 'fountain', 'reed', 'watercolor', 'eraser'];
export const brushNames: Record<Brush, string> = { pen: 'Pen', monoline: 'Monoline', marker: 'Marker', pencil: 'Pencil', crayon: 'Crayon', fountain: 'Fountain Pen', reed: 'Reed', watercolor: 'Watercolor', eraser: 'Eraser' };

export function BrushGlyph({ brush }: { brush: Brush }) {
  return <svg className="brush-glyph" viewBox="0 0 24 28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {(brush === 'pen' || brush === 'marker') && <><path d="m6 25 2-12h8l2 12M9 13l3-9 3 9M12 4V1" />{brush === 'marker' && <path d="M8 14h8" />}</>}
    {brush === 'monoline' && <><path d="M5 25v-7h14v7M8 18V9h8v9M12 9V1M5 22h14" /></>}
    {brush === 'pencil' && <><path d="M6 25v-9l6-14 6 14v9M6 16l3-3 3 3 3-3 3 3M10 7h4M9 25v-4h6v4" /></>}
    {brush === 'crayon' && <><path d="M6 25V13l6-11 6 11v12Z" fill="currentColor" strokeWidth="1" /><path d="M6 19h12" stroke="white" strokeOpacity=".6" /></>}
    {brush === 'fountain' && <><path d="M9 25v-7C3 13 8 5 12 2c4 3 9 11 3 16v7M12 4v12" /><circle cx="12" cy="16" r="1" fill="currentColor" /></>}
    {brush === 'reed' && <><path d="M5 25 8 4h8l3 21M8 4h8M11 4v14M14 4v14" /><path d="M8 4h8v4H8Z" fill="currentColor" /></>}
    {brush === 'watercolor' && <><path d="M12 2C9 7 5 11 7 16c1 3 9 3 10 0 2-5-2-9-5-14Z" fill="currentColor" /><path d="M9 18h6l1 4H8ZM9 22l-1 4M15 22l1 4" /></>}
    {brush === 'eraser' && <><path d="M5 26V5h14v21M5 18h14M5 22h14M10 22v4M14 22v4" /><path d="M5 5h14v6H5Z" fill="currentColor" /></>}
  </svg>;
}

interface ColorPanelProps {
  color: string; opacity: number;
  onColor: (color: string) => void; onOpacity: (opacity: number) => void;
  onClose: () => void; onEyedropper: () => void;
}

function ColorPanel({ color, opacity, onColor, onOpacity, onClose, onEyedropper }: ColorPanelProps) {
  useI18n();
  const [mode, setMode] = useState<'wheel' | 'rgb'>('wheel');
  const [hsv, setHsv] = useState(() => hexToHsv(color));
  const [hex, setHex] = useState(color.toUpperCase());
  const [saved, setSaved] = useState<string[]>(() => {
    try { const colors: unknown = JSON.parse(localStorage.getItem('revision-markup-swatches') ?? '[]'); return Array.isArray(colors) ? colors.slice(0, 30).map(value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : '') : []; }
    catch { return []; }
  });
  const wheel = useRef<HTMLDivElement>(null);
  useEffect(() => { setHsv(hexToHsv(color)); setHex(color.toUpperCase()); }, [color]);
  useEffect(() => { try { localStorage.setItem('revision-markup-swatches', JSON.stringify(saved)); } catch { /* Swatches are optional preferences; note persistence is independent. */ } }, [saved]);
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    if (event.type === 'pointermove' && !event.buttons) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const box = wheel.current!.getBoundingClientRect(), x = (event.clientX - box.left) / box.width * 2 - 1, y = (event.clientY - box.top) / box.height * 2 - 1;
    const h = (Math.atan2(y, x) * 180 / Math.PI + 90 + 360) % 360, s = Math.min(1, Math.hypot(x, y));
    const next = { h, s, v: hsv.v || 1 }; setHsv(next); onColor(hsvToHex(next.h, next.s, next.v));
  };
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  return <div className="mac-color-panel" role="dialog" aria-label={t("Colors")} onPointerDown={event => event.stopPropagation()}>
    <div className="mac-colors-title"><button aria-label={t("Close Colors")} onClick={onClose}><X size={13} /></button><strong>{t("Colors")}</strong><span /></div>
    <div className="mac-color-modes"><button className={mode === 'wheel' ? 'selected' : ''} aria-label={t("Color wheel")} aria-pressed={mode === 'wheel'} onClick={() => setMode('wheel')}><span className="mini-color-wheel" /></button><button className={mode === 'rgb' ? 'selected' : ''} aria-label={t("RGB sliders")} aria-pressed={mode === 'rgb'} onClick={() => setMode('rgb')}><SlidersHorizontal size={22} /></button></div>
    {mode === 'wheel' ? <>
      <div className="mac-color-wheel" ref={wheel} role="application" aria-label={t("Choose hue and saturation")} onPointerDown={pick} onPointerMove={pick} style={{ background: 'radial-gradient(circle, white 0%, #ffffff00 70%), conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }}>
        <span className="wheel-darkness" style={{ opacity: 1 - hsv.v }} /><span className="wheel-crosshair" style={{ left: `${50 + Math.sin(hsv.h * Math.PI / 180) * hsv.s * 50}%`, top: `${50 - Math.cos(hsv.h * Math.PI / 180) * hsv.s * 50}%` }} />
      </div>
      <label className="mac-color-slider"><span>{t("Brightness")}</span><input type="range" aria-label={t("Color brightness")} min="0" max="100" value={Math.round(hsv.v * 100)} style={{ background: `linear-gradient(to right, #000, ${hsvToHex(hsv.h, hsv.s, 1)})` }} onChange={event => { const v = Number(event.target.value) / 100; setHsv({ ...hsv, v }); onColor(hsvToHex(hsv.h, hsv.s, v)); }} /><output>{Math.round(hsv.v * 100)}%</output></label>
    </> : <div className="mac-rgb-sliders">{[t("Red"), t("Green"), t("Blue")].map((name, i) => <label key={name}><span>{name}</span><input type="range" aria-label={t("{color} channel", { color: name })} min="0" max="255" value={rgb[i]} onChange={event => { const next = [...rgb]; next[i] = Number(event.target.value); onColor(`#${next.map(value => value.toString(16).padStart(2, '0')).join('')}`); }} /><output>{rgb[i]}</output></label>)}</div>}
    <label className="mac-color-slider opacity-slider"><span>{t("Opacity")}</span><input type="range" aria-label={t("Ink opacity")} min="0" max="100" value={Math.round(opacity * 100)} onChange={event => onOpacity(Number(event.target.value) / 100)} /><output>{Math.round(opacity * 100)}%</output></label>
    <label className="mac-hex-color">{t("Hex color")}<input aria-label={t("Hex color")} value={hex} maxLength={7} onChange={event => { setHex(event.target.value); if (/^#[0-9a-f]{6}$/i.test(event.target.value)) onColor(event.target.value.toLowerCase()); }} onBlur={() => setHex(color.toUpperCase())} /><input type="color" aria-label={t("Custom ink color")} value={color} onChange={event => onColor(event.target.value)} /></label>
    <div className="mac-saved-colors"><div className="mac-current-color" style={{ background: color, opacity }} /><div className="mac-swatch-slots">{Array.from({ length: 30 }, (_, i) => <button key={i} title={saved[i] ? t("Use saved color") : t("Save current color")} aria-label={saved[i] ? t("Saved color {number}", { number: i + 1 }) : t("Save color in slot {number}", { number: i + 1 })} style={{ backgroundColor: saved[i] ?? '#fff' }} onClick={() => { if (saved[i]) onColor(saved[i]); else setSaved(previous => { const next = [...previous]; next[i] = color; return next; }); }} />)}</div></div>
    <button className="mac-eyedropper" aria-label={t("Pick color from drawing")} onClick={onEyedropper}><Pipette size={18} /><span>{t("Pick from drawing")}</span></button>
  </div>;
}

interface PaletteProps {
  brushActive?: boolean;
  brush: Brush; selection: boolean; selectionMode: 'box' | 'lasso'; color: string; width: number; opacity: number;
  eraserMode: 'object' | 'pixel'; menu: PaletteMenu; setMenu: Dispatch<SetStateAction<PaletteMenu>>;
  disabled: boolean; hasStrokes: boolean;
  onBrush: (brush: Brush) => void; onSelection: (mode: 'box' | 'lasso') => void;
  onColor: (color: string) => void; onWidth: (width: number) => void; onOpacity: (opacity: number) => void;
  onEraserMode: (mode: 'object' | 'pixel') => void; onShape: (shape: Shape) => void;
  onText: () => void; onClear: () => void; onEyedropper: () => void;
}
export const brushWidths = (brush: Brush) => brush === 'marker' || brush === 'watercolor' ? [5, 10, 18, 28, 42] : brush === 'eraser' ? [8, 16, 24, 40, 60] : brush === 'crayon' || brush === 'reed' ? [3, 6, 10, 16, 24] : [1.5, 3, 5, 8, 12];

export function MacPalette(props: PaletteProps) {
  useI18n();
  const { brush, color, menu, setMenu } = props;
  return <>
    {menu === 'tool' && <div className="mac-palette-popover mac-brush-popover" role="menu" aria-label={t("Drawing tools")}>
      <div className="mac-width-presets" role="group" aria-label={t("Stroke width")}>{brushWidths(brush).map((width, i) => <button key={width} aria-label={t("Stroke width {number}", { number: i + 1 })} aria-pressed={props.width === width} className={props.width === width ? 'selected' : ''} onClick={() => props.onWidth(width)}><svg viewBox="0 0 30 30"><path d="M6 5C-1 20 16 6 16 15s4 9 9 10" fill="none" stroke="currentColor" strokeWidth={1 + i * 1.4} strokeLinecap="round" /></svg></button>)}</div>
      {brushes.map(value => <button key={value} role="menuitemradio" aria-label={t(brushNames[value])} aria-checked={brush === value} className="mac-brush-option" onClick={() => { props.onBrush(value); setMenu(null); }}><span className="mac-brush-check">{brush === value && <Check size={17} />}</span><BrushGlyph brush={value} /><span>{t(brushNames[value])}</span></button>)}
      {brush === 'eraser' && <div className="eraser-modes"><button aria-pressed={props.eraserMode === 'object'} onClick={() => props.onEraserMode('object')}>{t("Object eraser")}</button><button aria-pressed={props.eraserMode === 'pixel'} onClick={() => props.onEraserMode('pixel')}>{t("Pixel eraser")}</button></div>}
    </div>}
    {menu === 'selection' && <div className="mac-palette-popover mac-selection-popover"><button onClick={() => { props.onSelection('box'); setMenu(null); }}><SquareDashed size={16} />{t("Rectangular selection")}{props.selectionMode === 'box' && <Check size={15} />}</button><button onClick={() => { props.onSelection('lasso'); setMenu(null); }}><Circle size={16} strokeDasharray="3 2" />{t("Lasso selection")}{props.selectionMode === 'lasso' && <Check size={15} />}</button></div>}
    {menu === 'color' && <div className="mac-palette-popover mac-color-popover" aria-label={t("Ink colors")}>
      <div className="mac-color-strip">{colorStrip.map(value => <button key={value} style={{ background: value }} aria-label={t("Choose color {color}", { color: value })} onClick={() => props.onColor(value)} />)}</div>
      <div className="mac-color-grid">{colorGrid.map((value, i) => <button key={i} aria-label={i === 0 ? t("No color") : t("Color swatch {number}", { number: i + 1 })} title={i === 0 ? t("No color") : value.toUpperCase()} style={{ background: value }} className={i === 0 ? 'no-color-cell' : ''} onClick={() => { if (i === 0) props.onOpacity(0); else { props.onColor(value); if (!props.opacity) props.onOpacity(1); } }} />)}</div>
      <button className="mac-show-colors" onClick={() => setMenu('colorPanel')}>{t("Show Colors…")}</button>
    </div>}
    {menu === 'colorPanel' && <ColorPanel color={color} opacity={props.opacity} onColor={props.onColor} onOpacity={props.onOpacity} onClose={() => setMenu(null)} onEyedropper={props.onEyedropper} />}
    {menu === 'add' && <div className="mac-palette-popover mac-shapes-popover" role="menu" aria-label={t("Shapes")}><div className="mac-shape-grid">{[
      { shape: 'line', icon: Minus }, { shape: 'arrow', icon: ArrowUpRight }, { shape: 'rectangle', icon: Square }, { shape: 'roundedRectangle', icon: RectangleHorizontal },
      { shape: 'ellipse', icon: Circle }, { shape: 'speechBubble', icon: MessageSquare }, { shape: 'star', icon: Star }, { shape: 'hexagon', icon: Hexagon },
    ].map(({ shape, icon: Icon }) => <button key={shape} role="menuitem" aria-label={t("Add {shape}", { shape: t(shape.replace(/([A-Z])/g, " $1").toLowerCase()) })} title={t(shape.replace(/([A-Z])/g, " $1").toLowerCase())} onClick={() => { props.onShape(shape as Shape); setMenu(null); }}><Icon size={22} strokeWidth={1.6} /></button>)}</div><button className="mac-clear-drawing" disabled={!props.hasStrokes} onClick={() => { props.onClear(); setMenu(null); }}>{t("Clear drawing")}</button></div>}
    <div className="mac-markup-palette" role="toolbar" aria-label={t("Markup tools")}>
      <button className={`mac-palette-button ${props.selection ? 'selected' : ''}`} aria-label={t("Selection")} aria-pressed={props.selection} title={t("Selection — click again for lasso")} disabled={props.disabled} onClick={() => { if (props.selection) setMenu(menu === 'selection' ? null : 'selection'); else { props.onSelection(props.selectionMode); setMenu(null); } }}><SquareDashed size={23} strokeWidth={1.8} /></button>
      <button className={`mac-palette-button mac-brush-trigger ${(props.brushActive ?? !props.selection) ? 'selected' : ''}`} aria-label={t("Drawing tools")} aria-haspopup="menu" aria-expanded={menu === 'tool'} title={t(brushNames[brush])} disabled={props.disabled} onClick={() => { props.onBrush(brush); setMenu(menu === 'tool' ? null : 'tool'); }}><BrushGlyph brush={brush} /><ChevronDown size={13} /></button>
      <button className={`mac-palette-button mac-color-trigger ${menu === 'color' || menu === 'colorPanel' ? 'expanded' : ''}`} aria-label={t("Ink color")} aria-expanded={menu === 'color' || menu === 'colorPanel'} title={t("Ink color")} disabled={props.disabled} onClick={() => setMenu(menu === 'color' ? null : 'color')}><span style={{ backgroundColor: color, opacity: Math.max(.2, props.opacity) }} />{!props.opacity && <i />}</button>
      <span className="mac-palette-divider" />
      <button className={`mac-palette-button ${menu === 'add' ? 'expanded' : ''}`} aria-label={t("Shapes")} aria-haspopup="menu" aria-expanded={menu === 'add'} title={t("Shapes")} disabled={props.disabled} onClick={() => setMenu(menu === 'add' ? null : 'add')}><svg width="25" height="25" viewBox="0 0 25 25" aria-hidden="true"><circle cx="9.5" cy="9.5" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.7" /><rect x="10" y="10" width="12.5" height="12.5" rx="1.5" fill="#fff" stroke="currentColor" strokeWidth="1.7" /></svg></button>
      <button className="mac-palette-button mac-text-trigger" aria-label={t("Add text")} title={t("Text")} disabled={props.disabled} onClick={props.onText}><span>A</span></button>
    </div>
  </>;
}

const textColors = ['#ffffff', '#bfbfbf', '#000000', '#6be0c8', '#e94ca2', '#782dff', '#f1483b', '#ee8e00', '#f7d03b', '#5ebf5d', '#58bfe5', '#285cf2'];

interface TextInspectorProps {
  stroke: Stroke; menu: PaletteMenu; setMenu: Dispatch<SetStateAction<PaletteMenu>>;
  onColor: (color: string) => void; onStyle: (style: Partial<TextStyle>) => void; onSize: (size: number) => void;
}

export function TextInspector({ stroke, menu, setMenu, onColor, onStyle, onSize }: TextInspectorProps) {
  useI18n();
  const style = { ...defaultTextStyle, ...stroke.textStyle };
  return <div className="mac-text-inspector" onPointerDown={event => event.stopPropagation()}>
    <div className="mac-text-mini-toolbar"><button aria-label={t("Text color")} aria-expanded={menu === 'textColor'} onClick={() => setMenu(menu === 'textColor' ? null : 'textColor')}><span style={{ background: stroke.color }} /></button><button aria-label={t("Text formatting")} aria-expanded={menu === 'textStyle'} onClick={() => setMenu(menu === 'textStyle' ? null : 'textStyle')}>Aa</button></div>
    {menu === 'textColor' && <div className="mac-text-popover mac-text-colors"><div>{textColors.map(value => <button key={value} aria-label={t("Text color {color}", { color: value })} aria-pressed={stroke.color === value} className={stroke.color === value ? 'selected' : ''} style={{ background: value }} onClick={() => onColor(value)} />)}</div><button className="mac-more-text-colors" onClick={() => setMenu('colorPanel')}>{t("More Text Colors")}</button></div>}
    {menu === 'textStyle' && <div className="mac-text-popover mac-text-formatting" role="group" aria-label={t("Text formatting options")}>
      <div className="mac-text-format-top"><div className="mac-text-marks">{([{ key: 'bold', label: t("Bold"), icon: Bold }, { key: 'italic', label: t("Italic"), icon: Italic }, { key: 'underline', label: t("Underline"), icon: Underline }, { key: 'strike', label: t("Strikethrough"), icon: Strikethrough }] as const).map(({ key, label, icon: Icon }) => <button key={key} aria-label={t("Drawing text {style}", { style: t(key === "strike" ? "strikethrough" : key) })} aria-pressed={style[key]} onClick={() => onStyle({ [key]: !style[key] })}><Icon size={18} /></button>)}</div><button className="mac-text-style-swatch" aria-label={t("Drawing text color picker")} onClick={() => setMenu('textColor')}><span style={{ background: stroke.color }} /></button></div>
      <div className="mac-font-controls"><button aria-label={t("Decrease font size")} onClick={() => onSize(Math.max(8, stroke.width - 1))}><Minus size={15} /></button><select aria-label={t("Font size")} value={stroke.width} onChange={event => onSize(Number(event.target.value))}>{[8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 72, ...(![8,10,12,14,16,18,20,24,28,32,36,48,64,72].includes(stroke.width) ? [stroke.width] : [])].sort((a,b) => a-b).map(size => <option key={size} value={size}>{size}</option>)}</select><button aria-label={t("Increase font size")} onClick={() => onSize(Math.min(120, stroke.width + 1))}><Plus size={15} /></button><select aria-label={t("Font family")} value={style.fontFamily} onChange={event => onStyle({ fontFamily: event.target.value })}>{['Helvetica', 'Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'PingFang SC', 'Songti SC', 'Heiti SC'].map(font => <option key={font} value={font}>{t(font)}</option>)}</select></div>
      <div className="mac-text-alignments">{([{ key: 'left', label: 'Left', icon: AlignLeft }, { key: 'center', label: 'Center', icon: AlignCenter }, { key: 'right', label: 'Right', icon: AlignRight }, { key: 'justify', label: 'Justify', icon: AlignJustify }] as const).map(({ key, label, icon: Icon }) => <button key={key} aria-label={t("Align text {alignment}", { alignment: getLocale() === "en" ? key : t(key === "left" ? "Left alignment" : key === "right" ? "Right alignment" : key) })} aria-pressed={style.align === key} onClick={() => onStyle({ align: key })}><Icon size={21} /></button>)}</div>
    </div>}
  </div>;
}
