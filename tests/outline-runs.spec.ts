import { test, expect } from '@playwright/test';
import { completeContainers, outlineRuns, type OutlineBlock, type OutlineRect } from '../src/revisions/outline-runs';

const rect = (top: number): OutlineRect => ({ left: 20, right: 100, top, bottom: top + 20 });
const block = (top: number, ...ids: string[]): OutlineBlock => ({ ids: new Set(ids), rect: rect(top) });

test('overlapping sections split at unassigned/empty blocks without surrounding unrelated content', () => {
  const runs = outlineRuns([block(0,'a'), block(30,'a','b'), block(60,'b'), block(90), block(120,'a')]);
  expect(runs.get('a')).toEqual([
    { left:20,right:100,top:0,bottom:50,first:0,last:1 },
    { left:20,right:100,top:120,bottom:140,first:4,last:4 },
  ]);
  expect(runs.get('b')).toEqual([{ left:20,right:100,top:30,bottom:80,first:1,last:2 }]);
});

test('complete nested containers include padding and borders; DOM-style rect getters work', () => {
  const measured = Object.create(null);
  Object.defineProperties(measured, Object.fromEntries(Object.entries(rect(30)).map(([key,value]) => [key,{ get:() => value }])));
  const first: OutlineBlock = { ids:new Set(['a']), rect:measured, containers:new Map([['a',[
    { left:10,right:110,top:20,bottom:90 }, { left:0,right:120,top:10,bottom:100 },
  ]]]) };
  expect(outlineRuns([first, block(60,'a')]).get('a')).toEqual([{ left:0,right:120,top:10,bottom:100,first:0,last:1 }]);
});

test('many independent sections read each block once instead of scanning all blocks per section', () => {
  for (const count of [1000, 2000, 4000]) {
    let visits = 0;
    const blocks = Array.from({ length:count }, (_, i): OutlineBlock => ({
      get ids() { visits++; return new Set([String(i)]); }, rect:rect(i * 30),
    }));
    const runs = outlineRuns(blocks);
    expect(visits).toBe(count);
    expect(runs.size).toBe(count);
    expect(runs.get(String(count - 1))![0].top).toBe((count - 1) * 30);
  }
});

test('nested container indexing keeps intersections local and visits a deep tree linearly', () => {
  let visits = 0;
  const node = (children: Element[] = [], container = false) => ({
    get children() { visits++; return children; }, matches:() => container,
  }) as unknown as Element;
  const a = node(), b = node(), c = node();
  const inner = node([a,b],true), outer = node([inner,c],true), root = node([outer]);
  const membership = new Map([
    [a,{ first:0,ids:new Set(['a','b']) }], [b,{ first:1,ids:new Set(['a']) }], [c,{ first:2,ids:new Set<string>() }],
  ]);
  const containers = completeContainers(root,membership);
  expect(containers.get(inner)?.ids).toEqual(new Set(['a']));
  expect(containers.has(outer)).toBe(false);
  expect(membership.get(a)?.ids).toEqual(new Set(['a','b']));
  visits = 0;
  let deep = a;
  for (let i = 0; i < 4000; i++) deep = node([deep],true);
  expect(completeContainers(deep,membership).size).toBe(3999);
  expect(visits).toBe(8000);
});
