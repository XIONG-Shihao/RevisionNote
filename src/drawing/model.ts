import type { Attachment } from '../types';

export type Brush = 'pen' | 'monoline' | 'marker' | 'pencil' | 'crayon' | 'fountain' | 'reed' | 'watercolor' | 'eraser';
export type Shape = 'line' | 'arrow' | 'rectangle' | 'roundedRectangle' | 'ellipse' | 'speechBubble' | 'star' | 'hexagon';
export type InkTool = Brush | Shape | 'text';
export type Tool = InkTool | 'lasso';
export interface TextStyle { fontFamily: string; bold: boolean; italic: boolean; underline: boolean; strike: boolean; align: 'left' | 'center' | 'right' | 'justify' }
export const defaultTextStyle: TextStyle = { fontFamily: 'Helvetica', bold: false, italic: false, underline: false, strike: false, align: 'center' };
export interface Point { x: number; y: number; pressure: number }
export interface Stroke {
  id: string;
  tool: InkTool;
  points: Point[];
  color: string;
  width: number;
  opacity: number;
  text?: string;
  textStyle?: TextStyle;
}
export interface Drawing {
  version: 1;
  width: number;
  height: number;
  strokes: Stroke[];
  paper: 'plain' | 'grid' | 'lines';
  background?: Attachment;
  legacyIds?: string[];
}
export interface Bounds { x: number; y: number; width: number; height: number }

export const createDrawing = (background?: Attachment): Drawing => ({ version: 1, width: 1000, height: 650, strokes: [], paper: 'plain', ...(background ? { background } : {}) });
export const isShape = (tool: Tool) => ['line', 'arrow', 'rectangle', 'roundedRectangle', 'ellipse', 'speechBubble', 'star', 'hexagon'].includes(tool);
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const translated = (stroke: Stroke, x: number, y: number): Stroke => ({ ...stroke, points: stroke.points.map(p => ({ ...p, x: p.x + x, y: p.y + y })) });

export function outline(stroke: Stroke): Point[] {
  const [a, b = a] = stroke.points;
  if (!a) return [];
  if (stroke.tool === 'rectangle' || stroke.tool === 'roundedRectangle') return [a, { ...a, x: b.x }, b, { ...b, x: a.x }, a];
  if (stroke.tool === 'star' || stroke.tool === 'hexagon') {
    const count = stroke.tool === 'star' ? 10 : 6;
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(a.x - b.x) / 2, ry = Math.abs(a.y - b.y) / 2;
    const points = Array.from({ length: count }, (_, i) => {
      const angle = -Math.PI / 2 + i / count * Math.PI * 2, radius = stroke.tool === 'star' && i % 2 ? .44 : 1;
      return { x: cx + Math.cos(angle) * rx * radius, y: cy + Math.sin(angle) * ry * radius, pressure: 1 };
    });
    return [...points, points[0]];
  }
  if (stroke.tool === 'speechBubble') {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y), bottom = y + h * .8;
    return [{ ...a, x, y }, { ...a, x: x + w, y }, { ...a, x: x + w, y: bottom }, { ...a, x: x + w * .4, y: bottom }, { ...a, x: x + w * .18, y: y + h }, { ...a, x: x + w * .18, y: bottom }, { ...a, x, y: bottom }, { ...a, x, y }];
  }
  if (stroke.tool === 'ellipse') return Array.from({ length: 49 }, (_, i) => {
    const angle = i / 48 * Math.PI * 2;
    return { x: (a.x + b.x) / 2 + Math.abs(a.x - b.x) / 2 * Math.cos(angle), y: (a.y + b.y) / 2 + Math.abs(a.y - b.y) / 2 * Math.sin(angle), pressure: 1 };
  });
  if (stroke.tool === 'arrow') {
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const head = Math.max(14, stroke.width * 4);
    const tip = (offset: number) => ({ ...b, x: b.x - head * Math.cos(angle + offset), y: b.y - head * Math.sin(angle + offset) });
    return [a, b, tip(.45), b, tip(-.45)];
  }
  return stroke.points;
}

export function strokeBounds(stroke: Stroke): Bounds {
  const points = outline(stroke);
  if (!points.length) return { x:0, y:0, width:0, height:0 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x); minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x); maxY = Math.max(maxY, point.y);
  }
  if (stroke.tool === 'text') {
    const width = Math.max(30, (stroke.text?.length ?? 4) * stroke.width * .62);
    const align = stroke.textStyle?.align ?? 'left';
    return { x: minX - (align === 'center' ? width / 2 : align === 'right' ? width : 0), y: minY - stroke.width, width, height: stroke.width * 1.3 };
  }
  const pad = stroke.width / 2 + 3;
  return { x: minX - pad, y: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 };
}

export function selectionBounds(strokes: Stroke[]): Bounds | null {
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    const box = strokeBounds(stroke);
    x = Math.min(x, box.x); y = Math.min(y, box.y);
    right = Math.max(right, box.x + box.width); bottom = Math.max(bottom, box.y + box.height);
  }
  return x === Infinity ? null : { x, y, width:right - x, height:bottom - y };
}

export const inBounds = (p: Point, b: Bounds, pad = 0) => p.x >= b.x - pad && p.x <= b.x + b.width + pad && p.y >= b.y - pad && p.y <= b.y + b.height + pad;

function segmentDistance(p: Point, a: Point, b: Point) {
  const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length)) : 0;
  return Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)));
}

export function hitsStroke(stroke: Stroke, p: Point, radius = 8): boolean {
  if (stroke.tool === 'eraser' || !inBounds(p, strokeBounds(stroke), radius)) return false;
  if (stroke.tool === 'text') return true;
  const points = outline(stroke);
  if (points.length === 1) return distance(p, points[0]) <= radius + stroke.width / 2;
  return points.some((point, i) => i > 0 && segmentDistance(p, points[i - 1], point) <= radius + stroke.width / 2);
}

export function inPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// Selection accepts a closed shape's interior; erasers still touch only actual ink.
export function hitsSelection(stroke: Stroke, point: Point, radius = 12): boolean {
  return hitsStroke(stroke, point, radius) || (isShape(stroke.tool) && !['line', 'arrow'].includes(stroke.tool) && inPolygon(point, outline(stroke)));
}

export function lassoSelect(strokes: Stroke[], polygon: Point[]): string[] {
  if (polygon.length < 3) {
    const hit = [...strokes].reverse().find(s => polygon[0] && hitsSelection(s, polygon[0]));
    return hit ? [hit.id] : [];
  }
  return strokes.filter(stroke => {
    if (stroke.tool === 'eraser') return false;
    const box = strokeBounds(stroke);
    return inPolygon({ x: box.x + box.width / 2, y: box.y + box.height / 2, pressure: 1 }, polygon) || outline(stroke).some(p => inPolygon(p, polygon));
  }).map(stroke => stroke.id);
}

export function constrain(start: Point, end: Point, square: boolean): Point {
  const dx = end.x - start.x, dy = end.y - start.y;
  if (square) { const size = Math.max(Math.abs(dx), Math.abs(dy)); return { ...end, x: start.x + Math.sign(dx || 1) * size, y: start.y + Math.sign(dy || 1) * size }; }
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4;
  const length = Math.hypot(dx, dy);
  return { ...end, x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length };
}

export function rulerPoint(p: Point, center: Point, angle: number): Point {
  const radians = angle * Math.PI / 180, x = Math.cos(radians), y = Math.sin(radians);
  const projection = (p.x - center.x) * x + (p.y - center.y) * y;
  return { ...p, x: center.x + projection * x + 38 * y, y: center.y + projection * y - 38 * x };
}

export class DrawingHistory {
  past: Drawing[] = [];
  future: Drawing[] = [];
  constructor(public present: Drawing) {}
  commit(next: Drawing): boolean {
    if (next === this.present || JSON.stringify(next) === JSON.stringify(this.present)) return false;
    this.past = [...this.past.slice(-74), this.present];
    this.present = next; this.future = [];
    return true;
  }
  undo(): Drawing | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(this.present); this.present = previous;
    return previous;
  }
  redo(): Drawing | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(this.present); this.present = next;
    return next;
  }
}
