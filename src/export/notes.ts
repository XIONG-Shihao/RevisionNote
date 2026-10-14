import type { JSONContent, Editor } from '@tiptap/react';
import type { Attachment, Note } from '../types';
import type { ParagraphChild } from 'docx';
import type { Drawing } from '../drawing/model';
import { canvasPixels, drawingPng, renderDrawing } from '../drawing/render';
import { desktop, storage } from '../storage';
import { t } from '../i18n';

export type ExportFormat = 'markdown' | 'docx' | 'pdf' | 'wechat';
export interface ExportAsset { name: string; data: number[] }
export interface NoteExport { name: string; format: ExportFormat; data: number[]; assets: ExportAsset[]; html?: string; width?: number }
export const safeName = (value: string) => value.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^\.+|[. ]+$/g, '').slice(0, 80) || 'Note';
const bytes = async (blob: Blob) => Array.from(new Uint8Array(await blob.arrayBuffer()));
const dataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });
const image = async (blob: Blob) => { const element = new Image(); element.src = await dataUrl(blob); await element.decode(); return element; };
const assetName = (attachment: Attachment) => {
  const suffix = attachment.name.match(/\.([a-z0-9]{1,10})$/i)?.[0] ?? '';
  let stem = safeName(suffix ? attachment.name.slice(0, -suffix.length) : attachment.name);
  while (new TextEncoder().encode(stem).length > 180) stem = Array.from(stem).slice(0, -1).join('');
  return `${attachment.id}-${stem}${suffix}`;
};
const mdEscape = (text: string) => text.replace(/([\\`*_{}[\]<>#|])/g, '\\$1');

async function resources(note: Note, format: ExportFormat) {
  const files = new Map<string, { attachment: Attachment; blob: Blob; name: string; url: string }>();
  const drawings = new Map<string, { drawing: Drawing; blob: Blob; name: string; url: string }>();
  const attachments: Attachment[] = [], drawingNodes: JSONContent[] = [];
  const visit = (node: JSONContent) => { if (node.type === 'attachment') attachments.push(node.attrs as Attachment); if (node.type === 'drawing') { drawingNodes.push(node); if (node.attrs?.document?.background) attachments.push(node.attrs.document.background); } node.content?.forEach(visit); };
  visit(note.content);
  for (const attachment of attachments) {
    if (files.has(attachment.id)) continue;
    // PDF/DOCX only embed pictures; do not load or base64-encode large audio
    // and video merely to export their filenames. Markdown retains every asset.
    const picture = attachment.mime.startsWith('image/');
    const blob = format === 'markdown' || picture ? await storage.attachmentBlob(attachment) : new Blob();
    files.set(attachment.id, { attachment, blob, name: assetName(attachment), url: picture && (format === 'pdf' || format === 'wechat') ? await dataUrl(blob) : '' });
  }
  const ink = note.content.attrs?.pageInk as Drawing | undefined;
  for (const node of drawingNodes) {
    if (!node.attrs?.document?.background && ink?.legacyIds?.includes(node.attrs?.id)) continue;
    const drawing = node.attrs!.document as Drawing;
    const background = drawing.background && format !== 'pdf' && format !== 'wechat' ? await image(files.get(drawing.background.id)!.blob) : undefined;
    const blob = format === 'pdf' || format === 'wechat' ? new Blob() : await drawingPng(drawing, background);
    drawings.set(node.attrs!.id, { drawing, blob, name: `${node.attrs!.id}.png`, url: '' });
  }
  if (ink?.strokes.length && format !== 'pdf' && format !== 'wechat') {
    const blob = await drawingPng(ink);
    drawings.set('page-ink', { drawing: ink, blob, name: 'markup.png', url: '' });
  }
  return { files, drawings };
}
type Resources = Awaited<ReturnType<typeof resources>>;
function markdown(content: JSONContent, assets: Resources, directory: string): string {
  const link = (name: string) => `${encodeURIComponent(directory)}/${encodeURIComponent(name)}`;
  const inline = (node: JSONContent): string => {
    if (node.type === 'hardBreak') return '  \n';
    if (node.text === undefined) return (node.content ?? []).map(inline).join('');
    let text = mdEscape(node.text);
    for (const mark of node.marks ?? []) {
      if (mark.type === 'code') text = '`' + node.text.replace(/`/g, '\\`') + '`';
      if (mark.type === 'bold') text = `**${text}**`;
      if (mark.type === 'italic') text = `*${text}*`;
      if (mark.type === 'strike') text = `~~${text}~~`;
      if (mark.type === 'underline') text = `<u>${text}</u>`;
      if (mark.type === 'link') text = `[${text}](${String(mark.attrs?.href ?? '').replace(/[()\s]/g, c => encodeURIComponent(c))})`;
    }
    return text;
  };
  const blocks = (node: JSONContent, depth = 0): string => {
    const children = node.content ?? [];
    switch (node.type) {
      case 'doc': return children.map(child => blocks(child)).join('\n\n');
      case 'heading': return '#'.repeat(node.attrs?.level ?? 1) + ' ' + inline(node);
      case 'paragraph': return inline(node);
      case 'codeBlock': return '```\n' + children.map(child => child.text ?? '').join('') + '\n```';
      case 'blockquote': return children.map(child => blocks(child)).join('\n\n').split('\n').map(line => '> ' + line).join('\n');
      case 'bulletList': case 'orderedList': case 'taskList': return children.map((item, index) => {
        const prefix = node.type === 'orderedList' ? `${(node.attrs?.start ?? 1) + index}. ` : node.type === 'taskList' ? `- [${item.attrs?.checked ? 'x' : ' '}] ` : '- ';
        return '  '.repeat(depth) + prefix + (item.content ?? []).map((child, i) => child.type?.endsWith('List') ? '\n' + blocks(child, depth + 1) : (i ? '\n' + '  '.repeat(depth + 1) : '') + blocks(child, depth + 1)).join('');
      }).join('\n');
      case 'table': {
        const rows = children.map(row => '| ' + (row.content ?? []).map(cell => (cell.content ?? []).map(inline).join('<br>')).join(' | ') + ' |');
        if (rows.length) rows.splice(1, 0, '| ' + (children[0].content ?? []).map(() => '---').join(' | ') + ' |');
        return rows.join('\n');
      }
      case 'attachment': { const file = assets.files.get(node.attrs!.id)!; return `${file.attachment.mime.startsWith('image/') ? '!' : ''}[${mdEscape(file.attachment.name)}](${link(file.name)})`; }
      case 'drawing': { const drawing = assets.drawings.get(node.attrs!.id); if (!drawing) return ''; return `![${t('Drawing')}](${link(drawing.name)})`; }
      case 'horizontalRule': return '---';
      default: return children.map(child => blocks(child, depth)).join('\n');
    }
  };
  return blocks(content) + (assets.drawings.has('page-ink') ? `\n\n![${t('Markup')}](${link('markup.png')})` : '') + '\n';
}

async function docx(note: Note, assets: Resources) {
  const d = await import('docx');
  const picture = async (blob: Blob) => {
    const source = await image(blob), ratio = Math.min(1, 510 / source.naturalWidth, 680 / source.naturalHeight), width = source.naturalWidth * ratio;
    const canvas = document.createElement('canvas'); canvas.width = source.naturalWidth; canvas.height = source.naturalHeight;
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    const png = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!), 'image/png'));
    return new d.Paragraph({ children: [new d.ImageRun({ type: 'png', data: new Uint8Array(await png.arrayBuffer()), transformation: { width, height: Math.min(680, source.naturalHeight * ratio) } })], spacing: { after: 160 } });
  };
  const runs = (node: JSONContent): ParagraphChild[] => {
    if (node.type === 'hardBreak') return [new d.TextRun({ break: 1 })];
    if (node.text === undefined) return (node.content ?? []).flatMap(runs);
    const has = (mark: string) => node.marks?.some(item => item.type === mark);
    const highlight = node.marks?.find(item => item.type === 'highlight')?.attrs?.color;
    const run = new d.TextRun({ text: node.text, bold: has('bold'), italics: has('italic'), strike: has('strike'), underline: has('underline') ? {} : undefined, font: { name: has('code') ? 'Courier New' : 'Arial', eastAsia: 'Microsoft YaHei' }, ...(highlight ? { shading: { fill: highlight.replace('#', '') } } : {}) });
    const link = node.marks?.find(mark => mark.type === 'link')?.attrs?.href;
    return link ? [new d.ExternalHyperlink({ link, children: [run] })] : [run];
  };
  const blocks = async (node: JSONContent, depth = 0, quote = false): Promise<(InstanceType<typeof d.Paragraph> | InstanceType<typeof d.Table>)[]> => {
    const children = node.content ?? [];
    if (node.type === 'blockquote') return (await Promise.all(children.map(child => blocks(child, depth, true)))).flat();
    if (node.type === 'table') return [new d.Table({ width: { size: 100, type: d.WidthType.PERCENTAGE }, rows: await Promise.all(children.map(async row => new d.TableRow({ children: await Promise.all((row.content ?? []).map(async cell => new d.TableCell({ children: await blocks(cell), columnSpan: cell.attrs?.colspan ?? 1, rowSpan: cell.attrs?.rowspan ?? 1 }))) }))) })];
    if (node.type === 'attachment') { const file = assets.files.get(node.attrs!.id)!; return file.attachment.mime.startsWith('image/') ? [await picture(file.blob)] : [new d.Paragraph({ children: [new d.TextRun(file.attachment.name)] })]; }
    if (node.type === 'drawing') { const drawing = assets.drawings.get(node.attrs!.id); return drawing ? [await picture(drawing.blob)] : []; }
    if (['bulletList', 'orderedList', 'taskList'].includes(node.type ?? '')) {
      const result: Awaited<ReturnType<typeof blocks>> = [];
      for (const item of children) {
        for (const [index, child] of (item.content ?? []).entries()) {
          if (index === 0 && child.type === 'paragraph') result.push(new d.Paragraph({ children: [...(node.type === 'taskList' ? [new d.TextRun(item.attrs?.checked ? '☑ ' : '☐ ')] : []), ...runs(child)], ...(node.type === 'bulletList' ? { bullet: { level: Math.min(depth, 8) } } : node.type === 'orderedList' ? { numbering: { reference: 'ordered', level: Math.min(depth, 8) } } : {}), spacing: { after: 100 } }));
          else result.push(...await blocks(child, depth + 1));
        }
      }
      return result;
    }
    if (['paragraph', 'heading', 'codeBlock'].includes(node.type ?? '')) return [new d.Paragraph({ children: node.type === 'codeBlock' ? children.flatMap(child => runs({ ...child, marks: [...(child.marks ?? []), { type: 'code' }] })) : runs(node), ...(quote ? { indent: { left: 360 }, border: { left: { style: d.BorderStyle.SINGLE, size: 6, color: 'cccccc', space: 8 } } } : {}), ...(node.type === 'heading' ? { heading: [d.HeadingLevel.HEADING_1, d.HeadingLevel.HEADING_2, d.HeadingLevel.HEADING_3][Math.min(3, node.attrs?.level ?? 1) - 1] } : {}), spacing: { after: 180, line: 300 } })];
    if (node.type === 'horizontalRule') return [new d.Paragraph({ border: { bottom: { style: d.BorderStyle.SINGLE, size: 4, color: 'cccccc' } } })];
    return (await Promise.all(children.map(child => blocks(child, depth, quote)))).flat();
  };
  const children = await blocks(note.content);
  if (assets.drawings.has('page-ink')) {
    const source = await image(assets.drawings.get('page-ink')!.blob);
    children.push(new d.Paragraph({ text: t('Markup'), heading: d.HeadingLevel.HEADING_2 }));
    for (let y = 0; y < source.naturalHeight; y += Math.max(1, Math.floor(source.naturalWidth * 1.2))) {
      const canvas = document.createElement('canvas'); canvas.width = source.naturalWidth; canvas.height = Math.min(Math.floor(source.naturalWidth * 1.2), source.naturalHeight - y);
      canvas.getContext('2d')!.drawImage(source, 0, y, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!), 'image/png')); children.push(await picture(blob));
    }
  }
  return d.Packer.toBlob(new d.Document({ title: note.title, creator: 'Revision Notes', styles: { default: { document: { run: { size: 22, font: { name: 'Arial', eastAsia: 'Microsoft YaHei' } } } } }, numbering: { config: [{ reference: 'ordered', levels: Array.from({ length: 9 }, (_, level) => ({ level, format: d.LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: d.AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 260 } } } })) }] }, sections: [{ children }] }));
}

async function pdfHTML(note: Note, editor: Editor, assets: Resources) {
  const page = editor.view.dom.closest('.note-page') as HTMLElement;
  const clone = page.cloneNode(true) as HTMLElement;
  const properties = ['display', 'visibility', 'position', 'left', 'right', 'top', 'bottom', 'width', 'max-width', 'height', 'padding', 'margin', 'border', 'border-radius', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'text-align', 'text-decoration', 'white-space', 'vertical-align', 'border-collapse', 'list-style-type', 'background-color', 'transform', 'transform-origin'];
  const originals = [page, ...page.querySelectorAll<HTMLElement>('*')], copies = [clone, ...clone.querySelectorAll<HTMLElement>('*')];
  for (let index = 0; index < originals.length; index++) {
    const source = originals[index], target = copies[index], style = getComputedStyle(source);
    for (const property of properties) target.style.setProperty(property, style.getPropertyValue(property));
    target.style.color = source.tagName === 'A' ? '#245b9a' : '#222';
    if (source.classList.contains('revision-linked') || source.classList.contains('selectedCell')) target.style.backgroundColor = 'transparent';
    if (source instanceof HTMLInputElement && source.type === 'checkbox') { target.replaceWith(document.createTextNode(source.checked ? '☑ ' : '☐ ')); }
    if (source instanceof HTMLImageElement && source.closest('.attachment-node')) {
      const id = source.closest('[data-attachment-id]')?.getAttribute('data-attachment-id');
      const file = id ? assets.files.get(id) : [...assets.files.values()].find(item => item.attachment.name === source.alt);
      if (file) (target as HTMLImageElement).src = file.url;
    }
    if (source.classList.contains('image-attachment-placeholder')) {
      // Export loads original assets independently of viewport preview loading.
      const id = source.closest('[data-attachment-id]')?.getAttribute('data-attachment-id');
      const file = id ? assets.files.get(id) : undefined;
      if (file) {
        const picture = document.createElement('img'); picture.src = file.url; picture.alt = file.attachment.name;
        picture.style.cssText = 'display:block;max-width:100%;max-height:480px;object-fit:contain;border-radius:6px';
        const caption = document.createElement('div'); caption.textContent = file.attachment.name;
        target.replaceChildren(picture, caption);
        target.style.width = 'auto'; target.style.height = 'auto'; target.style.maxHeight = 'none'; target.style.display = 'block';
      }
    }
    if (source instanceof HTMLCanvasElement) {
      const id = source.closest('[data-drawing-id]')?.getAttribute('data-drawing-id');
      const drawing = source.closest('.page-ink-preview') ? note.content.attrs?.pageInk as Drawing : id ? assets.drawings.get(id)?.drawing : undefined;
      const output = document.createElement('canvas');
      // Offscreen preview canvases have released their backing stores. Rasterize
      // the saved vectors at the displayed CSS size, not that 1 × 1 placeholder.
      const size = canvasPixels(source.clientWidth || drawing?.width || 1, source.clientHeight || drawing?.height || 1, Math.min(window.devicePixelRatio || 1, 2));
      output.width = size.width; output.height = size.height;
      if (drawing) renderDrawing(output, drawing, drawing.background ? await image(assets.files.get(drawing.background.id)!.blob) : undefined, !!source.closest('.page-ink-preview'));
      else output.getContext('2d')!.drawImage(source, 0, 0);
      const png = document.createElement('img'); png.src = output.toDataURL('image/png'); png.style.cssText = target.style.cssText; png.alt = t('Drawing'); target.replaceWith(png);
    }
  }
  clone.querySelectorAll('.revision-outline-layer,.document-bottom-space,.image-markup-action,.trash-banner,.note-recording-host').forEach(element => element.remove());
  clone.querySelectorAll('.media-attachment').forEach(element => { const label = element.querySelector('button')?.textContent ?? t('Attachment'); element.replaceChildren(document.createTextNode(label)); });
  clone.querySelectorAll('button').forEach(button => { const block = document.createElement('div'); block.style.cssText = button.style.cssText; block.append(...button.childNodes); button.replaceWith(block); });
  clone.querySelectorAll('[contenteditable]').forEach(element => element.removeAttribute('contenteditable'));
  clone.style.width = `${page.clientWidth}px`; clone.style.maxWidth = 'none'; clone.style.minHeight = `${Math.max(1, (note.content.attrs?.pageInk as Drawing | undefined)?.height ?? 1)}px`; clone.style.height = 'auto'; clone.style.background = '#fff'; clone.style.zoom = '1'; clone.style.overflow = 'hidden';
  clone.querySelectorAll('.page-ink-preview, .page-ink-preview *').forEach(element => (element as HTMLElement).style.visibility = 'visible');
  return { width: page.clientWidth, html: `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src data:;style-src 'unsafe-inline'"><title>${note.title.replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]!))}</title><style>*{box-sizing:border-box}html,body{margin:0;background:white;color:#222}img{max-width:100%}table{break-inside:auto}tr{break-inside:avoid}h1,h2,h3{break-after:avoid}p{orphans:2;widows:2}a{color:#245b9a}input,svg{display:none}</style></head><body>${clone.outerHTML}</body></html>` };
}
async function browserPDF(html: string, width: number) {
  const frame = document.createElement('iframe'); frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;height:900px;border:0`; const loaded = new Promise<void>(resolve => frame.onload = () => resolve());
  frame.srcdoc = html; document.body.append(frame);
  try {
    await loaded;
    const doc = frame.contentDocument!; await doc.fonts.ready;
    await Promise.all(Array.from(doc.images).map(img => img.decode().catch(() => undefined)));
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
    const height = Math.max(doc.body.scrollHeight, 1), pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth() - 56, pageHeight = pdf.internal.pageSize.getHeight() - 56;
    const sliceHeight = Math.floor(pageHeight * width / pageWidth);
    for (let y = 0; y < height; y += sliceHeight) {
      if (y) pdf.addPage();
      const canvas = await html2canvas(doc.body, { backgroundColor: '#fff', scale: 2, width, height: Math.min(sliceHeight, height - y), x: 0, y, windowWidth: width, windowHeight: height, logging: false });
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 28, 28, pageWidth, canvas.height / canvas.width * pageWidth);
    }
    return new Blob([pdf.output('arraybuffer')], { type: 'application/pdf' });
  } finally { frame.remove(); }
}
export async function buildNoteExport(note: Note, format: ExportFormat, editor: Editor): Promise<NoteExport> {
  const assets = await resources(note, format), name = safeName(note.title);
  if (format === 'markdown') return { name: `${name}.md`, format, data: Array.from(new TextEncoder().encode(markdown(note.content, assets, `${name}.assets`))), assets: await Promise.all([...assets.files.values(), ...assets.drawings.values()].map(async item => ({ name: item.name, data: await bytes(item.blob) }))) };
  if (format === 'docx') return { name: `${name}.docx`, format, data: await bytes(await docx(note, assets)), assets: [] };
  const snapshot = await pdfHTML(note, editor, assets);
  return { name: `${name}.pdf`, format, ...snapshot, assets: [], data: desktop ? [] : await bytes(await browserPDF(snapshot.html, snapshot.width)) };
}
