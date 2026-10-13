import { useDarkPaper } from '../appearance';
import { t, useI18n } from '../i18n';
import { useEffect, useLayoutEffect, useRef, useState, type CanvasHTMLAttributes } from 'react';
import type { Attachment } from '../types';
import { storage } from '../storage';
import { canvasPixels, renderDrawing } from './render';
import type { Drawing } from './model';

export function useDrawingImage(background?: Attachment) {
  useI18n();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!!background);
  useEffect(() => {
    let active = true, url: string | undefined;
    setImage(null); setError(''); setLoading(!!background);
    if (background) void storage.attachmentBlob(background).then(blob => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      const next = new Image();
      next.onload = () => { if (active) { setImage(next); setLoading(false); } };
      next.onerror = () => { if (active) { setError(t("This image could not be loaded.")); setLoading(false); } };
      next.src = url;
    }).catch(error => { if (active) { setError(String(error)); setLoading(false); } });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [background?.id]);
  return { image, loading, error };
}

interface Props extends CanvasHTMLAttributes<HTMLCanvasElement> { drawing: Drawing; image?: HTMLImageElement | null; transparent?: boolean }

export function DrawingCanvas({ drawing, image, transparent = false, ...props }: Props) {
  const darkPaper = useDarkPaper();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => setSize(value => value + 1));
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const target = canvas.current!;
    const rect = target.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = canvasPixels(rect.width, rect.height, ratio);
    if (target.width !== width) target.width = width;
    if (target.height !== height) target.height = height;
    renderDrawing(target, drawing, image, transparent, darkPaper && transparent && !drawing.background);
  }, [drawing, image, transparent, size, darkPaper]);
  return <canvas ref={canvas} {...props} />;
}
