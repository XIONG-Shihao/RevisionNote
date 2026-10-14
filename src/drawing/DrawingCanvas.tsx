import { useDarkPaper } from '../appearance';
import { t, useI18n } from '../i18n';
import { useEffect, useLayoutEffect, useState, type CanvasHTMLAttributes } from 'react';
import type { Attachment } from '../types';
import { storage } from '../storage';
import { useViewportActivity } from '../useViewportActivity';
import { canvasPixels, releaseDrawingCanvas, renderDrawing } from './render';
import type { Drawing } from './model';

export function useDrawingImage(background?: Attachment, active = true) {
  useI18n();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!!background);
  useEffect(() => {
    let mounted = true, url: string | undefined;
    setImage(null); setError(''); setLoading(!!background);
    if (background && active) void storage.attachmentBlob(background).then(blob => {
      if (!mounted) return;
      url = URL.createObjectURL(blob);
      const next = new Image();
      next.onload = () => { if (mounted) { setImage(next); setLoading(false); } };
      next.onerror = () => { if (mounted) { setError(t("This image could not be loaded.")); setLoading(false); } };
      next.src = url;
    }).catch(error => { if (mounted) { setError(String(error)); setLoading(false); } });
    return () => { mounted = false; if (url) URL.revokeObjectURL(url); };
  }, [background?.id, active]);
  return { image, loading, error };
}

interface Props extends CanvasHTMLAttributes<HTMLCanvasElement> { drawing: Drawing; image?: HTMLImageElement | null; transparent?: boolean; suspended?: boolean; incremental?: boolean }

export function DrawingCanvas({ drawing, image, transparent = false, suspended = false, incremental = false, ...props }: Props) {
  const darkPaper = useDarkPaper();
  const { ref: canvas, active } = useViewportActivity<HTMLCanvasElement>(false, !suspended);
  const [size, setSize] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => setSize(value => value + 1));
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const target = canvas.current!;
    if (!active) { releaseDrawingCanvas(target); return; }
    const rect = target.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = canvasPixels(rect.width, rect.height, ratio);
    if (target.width !== width) target.width = width;
    if (target.height !== height) target.height = height;
    renderDrawing(target, drawing, image, transparent, darkPaper && transparent && !drawing.background, incremental);
  }, [drawing, image, transparent, size, darkPaper, active, incremental]);
  return <canvas ref={canvas} {...props} />;
}
