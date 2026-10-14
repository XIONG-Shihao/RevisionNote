import { t, useI18n, errorText } from '../i18n';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { FileText, ArrowUpRight, LoaderCircle, AlertCircle, PenTool } from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import { DrawingContext } from '../drawing/DrawingNode';
import { createDrawing } from '../drawing/model';
import { storage } from '../storage';
import type { Attachment } from '../types';

const isImage = (mime: string) => ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp'].includes(mime);

function AttachmentView({ node, selected, editor, getPos }: NodeViewProps) {
  useI18n();
  const { open: openDrawing, readOnly } = useContext(DrawingContext);
  const attachment = node.attrs as Attachment;
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState('');
  const image = isImage(attachment.mime);
  const media = attachment.mime.startsWith('audio/') || attachment.mime.startsWith('video/');

  useEffect(() => {
    if (!image && !media) return;
    let active = true;
    let objectUrl: string | undefined;
    storage.attachmentBlob(attachment).then(blob => {
      if (active) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); }
    }).catch(error => { if (active) setError(String(error)); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [attachment.id, image, media]);

  const open = async () => {
    try { await storage.openAttachment(attachment); }
    catch (error) { setError(String(error)); }
  };

  const markup = () => {
    const position = getPos();
    if (typeof position !== 'number' || readOnly) return;
    const drawing = createDrawing(attachment), id = crypto.randomUUID();
    editor.commands.insertContentAt({ from: position, to: position + node.nodeSize }, [{ type: 'drawing', attrs: { id, document: drawing } }, { type: 'paragraph' }]);
    openDrawing({ editor, id, drawing, readOnly: false });
  };

  return <NodeViewWrapper className={`attachment-node ${selected ? 'selected' : ''}`} contentEditable={false} data-attachment-id={attachment.id}>
    {media && url ? <div className="media-attachment">{attachment.mime.startsWith('audio/') ? <audio controls src={url} aria-label={attachment.name} /> : <video controls src={url} playsInline aria-label={attachment.name} />}<button onClick={open} aria-label={t("Open attachment {name}", { name: attachment.name })}>{attachment.name}<ArrowUpRight size={14} /></button></div> : image && url ? <button className="image-attachment" onClick={open} title={t("Open {name}", { name: attachment.name })}>
      <img src={url} alt={attachment.name} draggable={false} />
      <span>{attachment.name}<ArrowUpRight size={13} /></span>
    </button> : <button className="file-attachment" onClick={open} aria-label={t("Open attachment {name}", { name: attachment.name })}>
      <span className="file-icon">{image && !error ? <LoaderCircle size={22} className="spin" /> : <FileText size={24} />}</span>
      <span className="file-info"><strong>{attachment.name}</strong><span>{attachment.size < 1024 ? `${attachment.size} B` : attachment.size < 1024 * 1024 ? `${(attachment.size / 1024).toFixed(1)} KB` : `${(attachment.size / (1024 * 1024)).toFixed(1)} MB`} · {image ? t("Image") : t("Attachment")}</span></span>
      <ArrowUpRight size={17} className="file-open" />
    </button>}
    {image && url && !readOnly && <button className="image-markup-action" aria-label={t("Mark up image {name}", { name: attachment.name })} onClick={markup}><PenTool size={13} />{t("Mark up image")}</button>}
    {error && <span className="attachment-error"><AlertCircle size={13} />{errorText(error)}</span>}
  </NodeViewWrapper>;
}

export const AttachmentNode = Node.create({
  name: 'attachment',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { id: { default: '' }, noteId: { default: '' }, name: { default: t("Attachment") }, mime: { default: 'application/octet-stream' }, size: { default: 0 } };
  },
  parseHTML() { return [{ tag: 'div[data-attachment]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-attachment': '' }), HTMLAttributes.name]; },
  renderText({ node }) { return node.attrs.name; },
  addNodeView() { return ReactNodeViewRenderer(AttachmentView); },
});
