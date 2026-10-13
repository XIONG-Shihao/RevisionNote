import { t } from './i18n';
import type { JSONContent } from '@tiptap/react';

export function createWelcome() {
const welcome: JSONContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: t("A little space for your thoughts") }] },
    { type: 'paragraph', content: [{ type: 'text', text: t("An idea, a list, a moment worth keeping. Make yourself at home.") }] },
    { type: 'paragraph' },
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: t("Start with something small") }] },
    { type: 'taskList', content: [
      { type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: t("Find a quiet place to write") }] }] },
      { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: t("Capture that idea before it slips away") }] }] },
      { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: t("Make a list for tomorrow") }] }] },
    ] },
    { type: 'paragraph' },
    { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: t("You don’t need a perfect first sentence. Just a first sentence.") }] }] },
    { type: 'paragraph' },
    { type: 'paragraph', content: [{ type: 'text', text: t("Everything saves automatically on this device. Use ") }, { type: 'text', text: '⌘N', marks: [{ type: 'code' }] }, { type: 'text', text: t(" to open a fresh note.") }] },
  ],
};

function plainText(node: JSONContent): string {
  if (node.text) return node.text;
  const separator = ['paragraph', 'heading'].includes(node.type ?? '') ? '' : '\n';
  return (node.content ?? []).map(plainText).join(separator);
}

return { content: welcome, text: plainText(welcome) };
}
