import { t, getLocale } from './i18n';
import { preserveCompletionDates } from './revisions/model';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { EMPTY_CONTENT, MAX_ATTACHMENT_SIZE, type Attachment, type Note } from './types';
import type { NoteExport } from './export/notes';

export const desktop = isTauri();
let browserDatabase: Promise<IDBDatabase> | undefined;

function database() {
  if (import.meta.env.VITE_BROWSER_TEST !== 'true') return Promise.reject(new Error(t('Open Revision Notes.app to use your notes.')));
  browserDatabase ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('revision-notes', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('notes', { keyPath: 'id' });
      request.result.createObjectStore('attachments', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { browserDatabase = undefined; reject(request.error); };
  });
  return browserDatabase;
}

async function transaction<T>(store: string, mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = operation(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error ?? request.error);
    tx.onabort = () => reject(tx.error ?? new Error('Storage transaction aborted'));
  });
}

export const storage = {
  async list(): Promise<Note[]> {
    if (!desktop) return transaction('notes', 'readonly', store => store.getAll());
    const bytes = await invoke<ArrayBuffer>('list_notes');
    return JSON.parse(new TextDecoder().decode(bytes));
  },
  async create(): Promise<Note> {
    if (desktop) return invoke('create_note');
    const timestamp = Date.now();
    const note: Note = { id: crypto.randomUUID(), title: 'New Note', text: '', content: structuredClone(EMPTY_CONTENT), createdAt: timestamp, updatedAt: timestamp, deletedAt: null };
    await transaction('notes', 'readwrite', store => store.add(note));
    return note;
  },
  async save(note: Note): Promise<void> {
    if (desktop) return invoke('update_note_raw', new TextEncoder().encode(JSON.stringify(note)));
    const db = await database();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('notes', 'readwrite');
      const store = tx.objectStore('notes');
      const request = store.get(note.id);
      request.onsuccess = () => {
        const previous = request.result as Note | undefined;
        if (!previous || previous.deletedAt) { tx.abort(); return; }
        try { store.put({ ...note, content: preserveCompletionDates(previous.content, note.content) }); }
        catch (error) { reject(error); tx.abort(); }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? request.error);
      tx.onabort = () => reject(tx.error ?? new Error('This note no longer exists or is in Recently Deleted'));
    });
  },
  async setDeleted(note: Note, deleted: boolean): Promise<Note> {
    const result = { ...note, deletedAt: deleted ? Date.now() : null };
    if (desktop) await invoke('set_note_deleted', { id: note.id, deleted });
    else await transaction('notes', 'readwrite', store => store.put(result));
    return result;
  },
  async attach(noteId: string, file: File): Promise<Attachment> {
    if (file.size > MAX_ATTACHMENT_SIZE) throw new Error(`${file.name} is larger than 20 MB.`);
    const mime = file.type || 'application/octet-stream';
    if (desktop) {
      const data = Array.from(new Uint8Array(await file.arrayBuffer()));
      return invoke('add_attachment', { noteId, name: file.name, mime, data });
    }
    const attachment: Attachment = { id: crypto.randomUUID(), noteId, name: file.name, mime, size: file.size };
    const data = await file.arrayBuffer();
    await transaction('attachments', 'readwrite', store => store.add({ ...attachment, data }));
    return attachment;
  },
  async attachmentBlob(attachment: Attachment): Promise<Blob> {
    if (desktop) {
      const bytes = await invoke<ArrayBuffer>('read_attachment', { id: attachment.id });
      return new Blob([new Uint8Array(bytes)], { type: attachment.mime });
    }
    const stored = await transaction<{ data: ArrayBuffer; file?: Blob } | undefined>('attachments', 'readonly', store => store.get(attachment.id));
    if (!stored) throw new Error('This attachment could not be found.');
    return stored.file ?? new Blob([stored.data], { type: attachment.mime });
  },
  async openLink(url: string): Promise<void> {
    if (desktop) return invoke('open_link', { url });
    window.open(url, '_blank', 'noopener,noreferrer');
  },
  async openAttachment(attachment: Attachment): Promise<void> {
    if (desktop) return invoke('open_attachment', { id: attachment.id });
    const url = URL.createObjectURL(await this.attachmentBlob(attachment));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = attachment.name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
  async pickAttachments(noteId: string): Promise<{ attachments: Attachment[]; errors: string[] }> {
    return invoke('pick_attachments', { noteId, locale: getLocale() });
  },
  async pickPhotos(noteId: string): Promise<{ attachments: Attachment[]; errors: string[] }> {
    return invoke('pick_photos', { noteId, locale: getLocale() });
  },
  async nativeAudio(action: 'start' | 'stop' | 'cancel', id: string): Promise<{ status?: string; data?: number[] }> {
    return invoke('native_audio', { action, id });
  },
  async exportNote(exported: NoteExport): Promise<{ status: string }> {
    if (desktop) return invoke('export_note', { export: exported, locale: getLocale() });
    let data = new Uint8Array(exported.data), name = exported.name;
    if (exported.assets.length) {
      const { zipSync } = await import('fflate');
      const directory = exported.name.replace(/\.md$/, '') + '.assets';
      data = zipSync(Object.fromEntries([[name, data], ...exported.assets.map(asset => [`${directory}/${asset.name}`, new Uint8Array(asset.data)])]));
      name = exported.name.replace(/\.md$/, '') + '.zip';
    }
    const url = URL.createObjectURL(new Blob([data])), anchor = document.createElement('a');
    anchor.href = url; anchor.download = name; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { status: exported.format === 'wechat' ? 'manual' : 'saved' };
  },
  async exportDrawing(blob: Blob): Promise<void> {
    if (desktop) {
      await invoke('export_drawing', { data: Array.from(new Uint8Array(await blob.arrayBuffer())), locale: getLocale() });
      return;
    }
    const url = URL.createObjectURL(blob), anchor = document.createElement('a');
    anchor.href = url; anchor.download = t('Drawing.png'); anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
};

export type SaveStatus = 'saved' | 'saving' | 'error';

// Keep each note's latest edit until its write succeeds. Note switching never drops a pending save.
export class SaveQueue {
  private pending = new Map<string, Note>();
  private running: Promise<void> | undefined;

  constructor(private notify: (status: SaveStatus, error?: string) => void) {}

  get hasPending() { return this.pending.size > 0; }

  enqueue(note: Note) {
    this.pending.set(note.id, note);
    this.notify('saving');
    void this.flush().catch(() => undefined);
  }

  flush(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.drain().finally(() => { this.running = undefined; });
    return this.running;
  }

  private async drain() {
    try {
      while (this.pending.size) {
        const [id, note] = this.pending.entries().next().value!;
        await storage.save(note);
        if (this.pending.get(id) === note) this.pending.delete(id);
      }
      this.notify('saved');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.notify('error', `Your latest changes haven't saved. ${message}`);
      throw error;
    }
  }
}
