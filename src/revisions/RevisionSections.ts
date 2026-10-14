import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type SelectionBookmark } from '@tiptap/pm/state';
import { Mapping } from '@tiptap/pm/transform';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { sectionTypes, type RevisionSection } from './model';

export const revisionFocus = new PluginKey('revisionFocus');
export const RevisionSections = Extension.create({
  name: 'revisionSections',
  addGlobalAttributes() {
    return [
      { types: ['doc'], attributes: { revisionSections: { default: [], rendered: false } } },
      { types: sectionTypes, attributes: { revisionIds: {
        default: [],
        parseHTML: () => [], // Clipboard content cannot import foreign section IDs; JSON keeps native anchors.
        renderHTML: attrs => ({ 'data-revision-block': JSON.stringify(attrs.revisionIds ?? []), ...(attrs.revisionIds?.length ? { 'data-revision-ids': attrs.revisionIds.join(' ') } : {}) }),
      } } },
    ];
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey('revisionAnchors'),
      appendTransaction(transactions, oldState, newState) {
        if (!transactions.some(tr => tr.docChanged) || transactions.some(tr => tr.getMeta('revisionMetadata'))) return null;
        // Marks and document attributes (including page ink) cannot split or join
        // paragraph anchors. Avoid positional lookups across the whole document.
        let changedRange = false;
        for (const transaction of transactions) for (const map of transaction.mapping.maps) map.forEach(() => { changedRange = true; });
        if (!changedRange) return null;
        const valid = new Set<string>(newState.doc.attrs.revisionSections.map((section: RevisionSection) => section.id));
        if (!valid.size) return null;
        const mapping = new Mapping();
        transactions.forEach(tr => mapping.appendMapping(tr.mapping));
        const tr = newState.tr;
        // Only old blocks touched by replacements can gain anchors through a
        // split/join. Map step ranges back to the original document once, merge
        // overlaps, and visit those ranges instead of every paragraph.
        const inverse = mapping.invert();
        const ranges: { from: number; to: number }[] = [];
        mapping.maps.forEach((map, index) => {
          const back = inverse.slice(mapping.maps.length - index);
          map.forEach((from, to) => ranges.push({
            from: Math.max(0, back.map(from, -1) - 1),
            to: Math.min(oldState.doc.content.size, back.map(to, 1) + 1),
          }));
        });
        ranges.sort((a, b) => a.from - b.from);
        const merged: typeof ranges = [];
        for (const range of ranges) {
          const previous = merged[merged.length - 1];
          if (previous && range.from <= previous.to) previous.to = Math.max(previous.to, range.to);
          else merged.push({ ...range });
        }
        const visited = new Set<number>();
        const carryAnchors = (node: PMNode, pos: number) => {
          if (visited.has(pos)) return;
          visited.add(pos);
          const ids = (node.attrs.revisionIds ?? []).filter((id: string) => valid.has(id));
          if (!ids.length || !node.content.size) return;
          const from = mapping.map(pos + 1, 1), to = mapping.map(pos + node.nodeSize - 1, -1);
          if (from >= to || from < 0 || to > tr.doc.content.size) return;
          // Joining two paragraphs keeps both sections; deleted ranges do not acquire new anchors.
          tr.doc.nodesBetween(from, to, (target, targetPos) => {
            if (!sectionTypes.includes(target.type.name) || targetPos + 1 >= to || targetPos + target.nodeSize - 1 <= from) return;
            const current = tr.doc.nodeAt(targetPos)!;
            const joined = [...new Set<string>([...current.attrs.revisionIds, ...ids])];
            if (joined.length !== current.attrs.revisionIds.length) tr.setNodeMarkup(targetPos, undefined, { ...current.attrs, revisionIds: joined });
          });
        };
        for (const range of merged) oldState.doc.nodesBetween(range.from, range.to, carryAnchors);
        return tr.docChanged ? tr.setMeta('addToHistory', false) : null;
      },
    }), new Plugin<string | null>({
      key: revisionFocus,
      state: { init: () => null, apply: (tr, value) => tr.getMeta(revisionFocus) === undefined ? value : tr.getMeta(revisionFocus) },
      props: { decorations(state) {
        const id = revisionFocus.getState(state);
        if (!id) return null;
        const decorations: Decoration[] = [];
        state.doc.descendants((node, pos) => {
          if (node.attrs.revisionIds?.includes(id)) decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: 'revision-linked' }));
        });
        return DecorationSet.create(state.doc, decorations);
      } },
    })];
  },
  addKeyboardShortcuts() {
    return { Enter: () => {
      const { selection } = this.editor.state;
      const parent = selection.$from.parent;
      // Pressing Return at a section's outer edge starts an unassigned paragraph.
      if (!selection.empty || !parent.attrs.revisionIds?.length || !['paragraph', 'heading'].includes(parent.type.name)
        || selection.$from.parentOffset !== parent.content.size || selection.$from.depth !== 1) return false;
      return this.editor.chain().splitBlock().command(({ tr }) => {
        const pos = tr.selection.$from.before();
        const node = tr.doc.nodeAt(pos);
        if (node) tr.setNodeMarkup(pos, undefined, { ...node.attrs, revisionIds: [] });
        return true;
      }).run();
    } };
  },
});

export function selectedBlocks(doc: PMNode, from: number, to: number) {
  const blocks: { pos: number; node: PMNode }[] = [];
  if (from === to) return blocks;
  doc.nodesBetween(from, to, (node, pos) => {
    if (sectionTypes.includes(node.type.name) && (node.isAtom ? pos < to && pos + node.nodeSize > from : pos + 1 < to && pos + node.nodeSize - 1 > from) && (node.textContent.trim() || node.isAtom)) blocks.push({ pos, node });
  });
  return blocks;
}
export function createSection(editor: Editor, bookmark: SelectionBookmark, section: RevisionSection) {
  const selection = bookmark.resolve(editor.state.doc);
  const blocks = selectedBlocks(editor.state.doc, selection.from, selection.to);
  if (!blocks.length) return false;
  editor.commands.command(({ tr }) => {
    for (const { pos, node } of blocks) tr.setNodeMarkup(pos, undefined, { ...node.attrs, revisionIds: [...new Set([...node.attrs.revisionIds, section.id])] });
    tr.setDocAttribute('revisionSections', [...tr.doc.attrs.revisionSections, section]).setMeta('addToHistory', false).setMeta('revisionMetadata', true);
    return true;
  });
  focusSection(editor, section.id);
  return true;
}
export function writeSections(editor: Editor, sections: RevisionSection[], removedId?: string) {
  editor.commands.command(({ tr }) => {
    if (removedId) tr.doc.descendants((node, pos) => {
      if (node.attrs.revisionIds?.includes(removedId)) tr.setNodeMarkup(pos, undefined, { ...node.attrs, revisionIds: node.attrs.revisionIds.filter((id: string) => id !== removedId) });
    });
    tr.setDocAttribute('revisionSections', sections).setMeta('addToHistory', false).setMeta('revisionMetadata', true);
    return true;
  });
}
export function focusSection(editor: Editor, id: string | null) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(revisionFocus, id));
  if (!id) return;
  let first: number | undefined;
  editor.state.doc.descendants((node, pos) => { if (first === undefined && node.attrs.revisionIds?.includes(id) && (node.textContent.trim() || node.isAtom)) first = pos; });
  if (first !== undefined) {
    const dom = editor.view.nodeDOM(first);
    const scroll = editor.view.dom.closest('.document-scroll');
    if (dom instanceof HTMLElement && scroll instanceof HTMLElement) {
      // Scroll only the note body, including when the paragraph already happens to
      // be visible. Screen-space offsets account for reading zoom automatically.
      const top = scroll.scrollTop + dom.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 18;
      scroll.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
    }
  }
}
