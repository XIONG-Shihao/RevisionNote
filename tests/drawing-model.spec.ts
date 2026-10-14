import { test, expect } from '@playwright/test';
import { createDrawing, DrawingHistory, strokeBounds, selectionBounds, type Stroke } from '../src/drawing/model';

test('bounds support long strokes without argument-limit errors or intermediate coordinate arrays', () => {
  const stroke: Stroke = { id:'long',tool:'monoline',width:2,color:'#222222',opacity:1,
    points:Array.from({ length:200000 }, (_, i) => ({ x:i,y:i % 100,pressure:1 })) };
  expect(strokeBounds(stroke)).toEqual({ x:-4,y:-4,width:200007,height:107 });
  expect(selectionBounds([stroke])).toEqual(strokeBounds(stroke));
  expect(selectionBounds([{ ...stroke, points:[] }])).toBeNull();
});

test('unchanged immutable history snapshots skip serialization; changed snapshots retain undo/redo', () => {
  const drawing = createDrawing();
  const history = new DrawingHistory(drawing);
  Object.defineProperty(drawing,'toJSON',{ value:() => { throw new Error('No-op history should not serialize'); }, configurable:true });
  expect(history.commit(drawing)).toBe(false);
  delete (drawing as unknown as { toJSON?:unknown }).toJSON;
  const next = { ...drawing, height:1000 };
  expect(history.commit(next)).toBe(true);
  expect(history.undo()).toBe(drawing);
  expect(history.redo()).toBe(next);
});
