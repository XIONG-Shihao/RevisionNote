import type { JSONContent } from '@tiptap/react';

export interface Note {
  id: string;
  title: string;
  text: string;
  content: JSONContent;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface Attachment {
  id: string;
  noteId: string;
  name: string;
  mime: string;
  size: number;
}

export const EMPTY_CONTENT: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };
export const MAX_ATTACHMENT_SIZE = 20 * 1024 * 1024;
