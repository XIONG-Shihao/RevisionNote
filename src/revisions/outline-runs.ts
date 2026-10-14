export interface OutlineRect { left: number; right: number; top: number; bottom: number }
export interface OutlineBlock {
  ids: ReadonlySet<string>;
  rect: OutlineRect;
  containers?: Map<string, OutlineRect[]>;
}
export interface OutlineRun extends OutlineRect { first: number; last: number }
export interface ContainerMembership { first: number; ids: ReadonlySet<string> }

// Postorder visits each DOM element at most twice, including deeply nested
// lists. Copy an ID set only when merging branches; never mutate a child's set.
export function completeContainers(root: Element, blocks: ReadonlyMap<Element, ContainerMembership>): Map<Element, ContainerMembership> {
  const result = new Map<Element, ContainerMembership>();
  const summaries = new WeakMap<Element, ContainerMembership>();
  const stack: { element:Element; visited:boolean }[] = [{ element:root, visited:false }];
  while (stack.length) {
    const { element, visited } = stack.pop()!;
    const block = blocks.get(element);
    if (block) { summaries.set(element, block); continue; }
    if (!visited) {
      stack.push({ element, visited:true });
      for (const child of element.children) stack.push({ element:child, visited:false });
      continue;
    }
    let summary: ContainerMembership | undefined;
    let merged: Set<string> | undefined;
    for (const child of element.children) {
      const inside = summaries.get(child);
      if (!inside) continue;
      if (!summary) summary = inside;
      else {
        merged ??= new Set(summary.ids);
        for (const id of merged) if (!inside.ids.has(id)) merged.delete(id);
        summary = { first:Math.min(summary.first, inside.first), ids:merged };
      }
    }
    if (summary) {
      summaries.set(element, summary);
      if (element !== root && summary.ids.size && element.matches('li,blockquote,table,.tableWrapper')) result.set(element, summary);
    }
  }
  return result;
}

function include(run: OutlineRect, rect: OutlineRect) {
  run.left = Math.min(run.left, rect.left); run.right = Math.max(run.right, rect.right);
  run.top = Math.min(run.top, rect.top); run.bottom = Math.max(run.bottom, rect.bottom);
}

// O(blocks + section memberships + complete-container memberships). An absent
// section need not be checked against every block: its last index detects gaps.
export function outlineRuns(blocks: readonly OutlineBlock[]): Map<string, OutlineRun[]> {
  const result = new Map<string, OutlineRun[]>();
  blocks.forEach((block, index) => {
    for (const id of block.ids) {
      let runs = result.get(id);
      if (!runs) { runs = []; result.set(id, runs); }
      let run = runs.at(-1);
      if (!run || run.last !== index - 1) {
        run = { left: block.rect.left, right: block.rect.right, top: block.rect.top, bottom: block.rect.bottom, first: index, last: index };
        runs.push(run);
      }
      include(run, block.rect);
      for (const rect of block.containers?.get(id) ?? []) include(run, rect);
      run.last = index;
    }
  });
  return result;
}
