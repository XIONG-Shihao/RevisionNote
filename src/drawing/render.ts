import { displayInkColor } from '../appearance';
import { t } from '../i18n';
import { outline, type Drawing, type Point, type Stroke } from './model';

const inkLayers = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
const inkBases = new WeakMap<HTMLCanvasElement, { canvas: HTMLCanvasElement; strokes: Stroke[]; width: number; height: number; dark: boolean }>();

// Release offscreen backing stores while keeping the canvas's CSS geometry.
export function releaseDrawingCanvas(canvas: HTMLCanvasElement) {
  const base = inkBases.get(canvas);
  if (base) { base.canvas.width = 1; base.canvas.height = 1; inkBases.delete(canvas); }
  const layer = inkLayers.get(canvas);
  if (layer) { layer.width = 1; layer.height = 1; inkLayers.delete(canvas); }
  if (canvas.width !== 1) canvas.width = 1;
  if (canvas.height !== 1) canvas.height = 1;
}

export function canvasPixels(width: number, height: number, scale: number) {
  const ratio = Math.min(scale, 8192 / Math.max(width, height), Math.sqrt(16_000_000 / (width * height)));
  return { width: Math.max(1, Math.floor(width * ratio)), height: Math.max(1, Math.floor(height * ratio)) };
}

function smoothPath(ctx: CanvasRenderingContext2D, points: Point[]) {
  const first = points[0];
  ctx.beginPath(); ctx.moveTo(first.x, first.y);
  if (points.length === 1) { ctx.lineTo(first.x + .01, first.y); return; }
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], next = points[i + 1];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
}

function renderStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (!stroke.points.length) return;
  ctx.save();
  ctx.strokeStyle = stroke.color; ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.width; ctx.globalAlpha = stroke.opacity;
  ctx.lineCap = stroke.tool === 'marker' ? 'square' : 'round'; ctx.lineJoin = 'round';
  if (stroke.tool === 'eraser') { ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = 1; }
  const [a, b = a] = stroke.points;
  if (stroke.tool === 'text') {
    const style = stroke.textStyle;
    ctx.font = `${style?.italic ? 'italic ' : ''}${style?.bold ? '700' : '400'} ${stroke.width}px "${style?.fontFamily ?? 'Helvetica'}", sans-serif`;
    ctx.textAlign = style?.align === 'center' || style?.align === 'right' ? style.align : 'left';
    ctx.fillText(stroke.text ?? t("Text"), a.x, a.y);
    if (style?.underline || style?.strike) {
      const width = ctx.measureText(stroke.text ?? t("Text")).width;
      const x = a.x - (style.align === 'center' ? width / 2 : style.align === 'right' ? width : 0);
      ctx.lineWidth = Math.max(1, stroke.width / 18);
      for (const y of [style.underline ? a.y + stroke.width * .12 : null, style.strike ? a.y - stroke.width * .3 : null]) {
        if (y !== null) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + width, y); ctx.stroke(); }
      }
    }
  } else if (stroke.tool === 'rectangle') {
    ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  } else if (stroke.tool === 'roundedRectangle') {
    const width = Math.abs(a.x - b.x), height = Math.abs(a.y - b.y);
    ctx.beginPath(); ctx.roundRect(Math.min(a.x, b.x), Math.min(a.y, b.y), width, height, Math.min(16, width / 4, height / 4)); ctx.stroke();
  } else if (stroke.tool === 'ellipse') {
    ctx.beginPath(); ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(a.x - b.x) / 2, Math.abs(a.y - b.y) / 2, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (['arrow', 'line', 'star', 'hexagon', 'speechBubble'].includes(stroke.tool)) {
    const points = outline(stroke); ctx.beginPath(); ctx.moveTo(a.x, a.y);
    ctx.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.stroke();
  } else if ((stroke.tool === 'fountain' || stroke.tool === 'reed') && stroke.points.length > 1) {
    ctx.lineCap = stroke.tool === 'reed' ? 'butt' : 'round';
    for (let i = 1; i < stroke.points.length; i++) {
      const previous = stroke.points[i - 1], p = stroke.points[i];
      const angle = Math.atan2(p.y - previous.y, p.x - previous.x);
      ctx.lineWidth = stroke.width * (.25 + Math.abs(Math.sin(angle + Math.PI / 4)) * 1.4) * (.65 + p.pressure * .5);
      ctx.beginPath(); ctx.moveTo(previous.x, previous.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
  } else if (stroke.tool === 'watercolor') {
    ctx.shadowColor = stroke.color; ctx.shadowBlur = stroke.width * .18;
    for (const [scale, alpha] of [[1.35, .08], [1.1, .13], [.88, .2], [.7, .13]]) {
      ctx.lineWidth = stroke.width * scale; ctx.globalAlpha = stroke.opacity * alpha;
      smoothPath(ctx, stroke.points); ctx.stroke();
    }
  } else if (stroke.tool === 'pen' && stroke.points.length > 1) {
    // Pressure changes the nib width on pointer devices that supply it.
    for (let i = 1; i < stroke.points.length; i++) {
      const previous = stroke.points[i - 1], p = stroke.points[i];
      ctx.lineWidth = stroke.width * (.5 + (previous.pressure + p.pressure) / 2 * .8);
      ctx.beginPath(); ctx.moveTo(previous.x, previous.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
  } else {
    if (stroke.tool === 'pencil') ctx.globalAlpha *= .55;
    if (stroke.tool === 'crayon') ctx.globalAlpha *= .55;
    smoothPath(ctx, stroke.points); ctx.stroke();
    if (stroke.tool === 'pencil') {
      // Reproducible fine graphite lines; no external textures or raster assets.
      ctx.lineWidth = Math.max(.45, stroke.width * .17); ctx.globalAlpha = stroke.opacity * .23;
      for (let pass = 0; pass < 3; pass++) {
        smoothPath(ctx, stroke.points.map((p, i) => ({ ...p, x: p.x + Math.sin(i * 2.17 + pass) * stroke.width * .35, y: p.y + Math.cos(i * 1.73 + pass) * stroke.width * .35 })));
        ctx.stroke();
      }
    }
    if (stroke.tool === 'crayon') {
      ctx.globalAlpha = stroke.opacity * .24;
      for (let pass = 0; pass < 5; pass++) {
        ctx.lineWidth = Math.max(.5, stroke.width * .18);
        smoothPath(ctx, stroke.points.map((p, i) => ({ ...p, x: p.x + Math.sin(i * 4.1 + pass * 1.7) * stroke.width * .3, y: p.y + Math.cos(i * 3.3 + pass * 2.1) * stroke.width * .3 })));
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function drawInk(ctx: CanvasRenderingContext2D, drawing: Drawing, darkPaper = false) {
  drawing.strokes.forEach(stroke => renderStroke(ctx, darkPaper ? { ...stroke, color: displayInkColor(stroke.color, true) } : stroke));
}

export function drawPaper(ctx: CanvasRenderingContext2D, drawing: Drawing, image?: HTMLImageElement | null, transparent = false) {
  if (!transparent) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, drawing.width, drawing.height); }
  if (drawing.paper !== 'plain') {
    ctx.beginPath(); ctx.lineWidth = .65; ctx.strokeStyle = '#e5e8ee';
    for (let y = 32; y < drawing.height; y += 32) { ctx.moveTo(0, y); ctx.lineTo(drawing.width, y); }
    if (drawing.paper === 'grid') for (let x = 32; x < drawing.width; x += 32) { ctx.moveTo(x, 0); ctx.lineTo(x, drawing.height); }
    ctx.stroke();
  }
  if (image) {
    const scale = Math.min(drawing.width / image.naturalWidth, drawing.height / image.naturalHeight);
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    ctx.drawImage(image, (drawing.width - width) / 2, (drawing.height - height) / 2, width, height);
  }
}

export function renderDrawing(canvas: HTMLCanvasElement, drawing: Drawing, image?: HTMLImageElement | null, transparent = false, darkPaper = false, incremental = false) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.resetTransform(); ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / drawing.width, canvas.height / drawing.height);
  drawPaper(ctx, drawing, image, transparent);
  // Erasure applies only to ink, never to the paper or an attached photo.
  let layer = inkLayers.get(canvas);
  if (!layer) { layer = document.createElement('canvas'); inkLayers.set(canvas, layer); }
  if (layer.width !== canvas.width) layer.width = canvas.width;
  if (layer.height !== canvas.height) layer.height = canvas.height;
  const ink = layer.getContext('2d')!;
  ink.resetTransform(); ink.clearRect(0, 0, layer.width, layer.height);
  if (incremental && drawing.strokes.length) {
    // Gesture previews replace only the last stroke. Earlier stroke objects are
    // immutable; moving/recoloring/undo, resizing or theme changes invalidate it.
    let base = inkBases.get(canvas);
    const count = drawing.strokes.length - 1;
    if (!base || base.canvas.width !== layer.width || base.canvas.height !== layer.height
      || base.width !== drawing.width || base.height !== drawing.height || base.dark !== darkPaper
      || base.strokes.length !== count || !base.strokes.every((stroke, i) => stroke === drawing.strokes[i])) {
      const buffer = base?.canvas ?? document.createElement('canvas');
      buffer.width = layer.width; buffer.height = layer.height;
      const strokes = drawing.strokes.slice(0, count), context = buffer.getContext('2d')!;
      context.scale(layer.width / drawing.width, layer.height / drawing.height);
      drawInk(context, { ...drawing, strokes }, darkPaper);
      base = { canvas: buffer, strokes, width: drawing.width, height: drawing.height, dark: darkPaper };
      inkBases.set(canvas, base);
    }
    ink.drawImage(base.canvas, 0, 0);
    ink.scale(layer.width / drawing.width, layer.height / drawing.height);
    drawInk(ink, { ...drawing, strokes: drawing.strokes.slice(-1) }, darkPaper);
  } else {
    ink.scale(layer.width / drawing.width, layer.height / drawing.height); drawInk(ink, drawing, darkPaper);
  }
  ctx.drawImage(layer, 0, 0, drawing.width, drawing.height);
}

export async function drawingPng(drawing: Drawing, image?: HTMLImageElement | null): Promise<Blob> {
  const canvas = document.createElement('canvas'), size = canvasPixels(drawing.width, drawing.height, 2);
  canvas.width = size.width; canvas.height = size.height;
  renderDrawing(canvas, drawing, image);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error(t("Could not export this drawing."))), 'image/png'));
}
