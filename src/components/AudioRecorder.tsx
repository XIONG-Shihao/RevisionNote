import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, Square, X, RotateCcw } from 'lucide-react';
import { t, useI18n, errorText } from '../i18n';
import { MAX_ATTACHMENT_SIZE } from '../types';
import { localInput } from '../revisions/model';
import { desktop, storage } from '../storage';

export interface AudioRecorderHandle { finish: () => Promise<void> }
type Stage = 'ready' | 'opening' | 'recording' | 'stopping' | 'preview' | 'saving';
interface Props { host: HTMLElement | null; onClose: () => void; onAttach: (file: File) => Promise<void> }

// The session lives outside the editor, so switching notes can finish and save
// it even after the original editor has been destroyed. Only its UI is portaled.
export const AudioRecorder = forwardRef<AudioRecorderHandle, Props>(function AudioRecorder({ host, onClose, onAttach }, ref) {
  useI18n();
  const [state, setState] = useState<Stage>('ready');
  const stage = useRef<Stage>('ready');
  const changeStage = (value: Stage) => { stage.current = value; if (active.current) setState(value); };
  const [elapsed, setElapsed] = useState(0), [error, setError] = useState('');
  const [preview, setPreview] = useState('');
  const stream = useRef<MediaStream | null>(null), recorder = useRef<MediaRecorder | null>(null);
  const nativeId = useRef<string | null>(null);
  const active = useRef(true), previewUrl = useRef(''), started = useRef(0), blobRef = useRef<Blob | null>(null);
  const stopPromise = useRef<Promise<Blob | null> | null>(null), savePromise = useRef<Promise<void> | null>(null);
  const stopResult = useRef<{ resolve: (blob: Blob) => void; reject: (error: Error) => void } | null>(null);
  const finishRef = useRef<() => Promise<void>>(async () => undefined);
  useImperativeHandle(ref, () => ({ finish: () => finishRef.current() }), []);
  const release = () => { stream.current?.getTracks().forEach(track => track.stop()); stream.current = null; };
  const remember = (blob: Blob) => {
    blobRef.current = blob;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = URL.createObjectURL(blob); setPreview(previewUrl.current); changeStage('preview');
  };
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (nativeId.current) void storage.nativeAudio('cancel', nativeId.current).catch(() => undefined);
      if (recorder.current?.state !== 'inactive') recorder.current?.stop();
      release(); if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    };
  }, []);
  useEffect(() => {
    if (state !== 'recording') return;
    const timer = setInterval(() => {
      const seconds = Math.floor((Date.now() - started.current) / 1000); setElapsed(seconds);
      if (nativeId.current && seconds >= 1300) { setError(t('Recording reached 20 MB and stopped automatically.')); void stop().catch(showError); }
    }, 250);
    return () => clearInterval(timer);
  }, [state]);
  const showError = (failure: unknown) => { if (active.current) setError(errorText(failure)); };
  const start = async () => {
    if (!['ready', 'preview'].includes(stage.current) || savePromise.current) return;
    setError(''); changeStage('opening'); setElapsed(0); stopPromise.current = null; blobRef.current = null;
    if (previewUrl.current) { URL.revokeObjectURL(previewUrl.current); previewUrl.current = ''; setPreview(''); }
    try {
      if (desktop) {
        const id = crypto.randomUUID(); nativeId.current = id;
        const result = await storage.nativeAudio('start', id);
        if (!active.current || result.status === 'cancelled') { await storage.nativeAudio('cancel', id); return; }
        started.current = Date.now(); changeStage('recording'); return;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('unsupported');
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) { microphone.getTracks().forEach(track => track.stop()); return; }
      stream.current = microphone;
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      const capture = new MediaRecorder(microphone, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 128000 });
      recorder.current = capture;
      const chunks: Blob[] = []; let size = 0, limited = false;
      capture.ondataavailable = event => {
        if (!event.data.size) return;
        if (size + event.data.size > MAX_ATTACHMENT_SIZE) { limited = true; if (capture.state === 'recording') capture.stop(); return; }
        chunks.push(event.data); size += event.data.size;
      };
      capture.onstop = () => {
        release();
        if (!active.current || recorder.current !== capture) return;
        const result = stopResult.current; stopResult.current = null;
        if (!size || size > MAX_ATTACHMENT_SIZE) {
          const failure = new Error(size ? 'Recording exceeds 20 MB. Try a shorter recording.' : 'No audio was recorded. Please try again.');
          changeStage('ready'); showError(failure); result?.reject(failure); return;
        }
        const blob = new Blob(chunks, { type: capture.mimeType }); remember(blob); result?.resolve(blob);
        if (limited) setError(t('Recording reached 20 MB and stopped automatically.'));
      };
      capture.onerror = () => {
        release();
        const failure = new Error('Could not record audio. Please try again.');
        const result = stopResult.current; stopResult.current = null;
        if (active.current) { changeStage('ready'); showError(failure); } result?.reject(failure);
      };
      capture.start(1000); started.current = Date.now(); changeStage('recording');
    } catch (failure) {
      release(); if (!active.current) return;
      if (nativeId.current) { void storage.nativeAudio('cancel', nativeId.current).catch(() => undefined); nativeId.current = null; }
      changeStage('ready');
      if (desktop) { showError(failure); return; }
      setError(t(failure instanceof DOMException && failure.name === 'NotAllowedError' ? 'Microphone access was denied. Enable it in System Settings to record audio.' : 'No microphone is available, or audio recording is not supported.'));
    }
  };
  const stop = (): Promise<Blob | null> => {
    if (blobRef.current) return Promise.resolve(blobRef.current);
    if (stopPromise.current) return stopPromise.current;
    if (stage.current !== 'recording') return Promise.resolve(null);
    changeStage('stopping');
    const id = nativeId.current; nativeId.current = null;
    stopPromise.current = id ? storage.nativeAudio('stop', id).then(result => {
      if (!result.data?.length) throw new Error('No audio was recorded. Please try again.');
      const blob = new Blob([new Uint8Array(result.data)], { type: 'audio/mp4' });
      if (active.current) remember(blob); return blob;
    }) : new Promise<Blob>((resolve, reject) => {
      stopResult.current = { resolve, reject };
      try { recorder.current!.stop(); } catch (failure) { stopResult.current = null; reject(failure); }
    });
    return stopPromise.current.catch(failure => { changeStage('ready'); stopPromise.current = null; throw failure; });
  };
  const finish = (): Promise<void> => {
    if (savePromise.current) return savePromise.current;
    // Closing during a permission prompt cancels the pending request, rather
    // than waiting for permission and unexpectedly starting a microphone.
    if (stage.current === 'opening' || stage.current === 'ready') {
      active.current = false;
      const id = nativeId.current; nativeId.current = null;
      if (id) void storage.nativeAudio('cancel', id).catch(() => undefined);
      onClose(); return Promise.resolve();
    }
    savePromise.current = (async () => {
      const blob = await stop();
      if (!blob) return;
      changeStage('saving');
      const suffix = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
      await onAttach(new File([blob], `${t('Recording')} ${localInput(started.current).replace('T', ' ').replace(/:/g, '-')}.${suffix}`, { type: blob.type }));
      onClose();
    })().catch(failure => { changeStage(blobRef.current ? 'preview' : 'ready'); showError(failure); throw failure; }).finally(() => { savePromise.current = null; });
    return savePromise.current;
  };
  finishRef.current = finish;
  const finishFromUI = () => { void finish().catch(() => undefined); };
  if (!host) return null;
  return createPortal(<section className="audio-recorder inline-audio-recorder" role="region" aria-label={t('Record Audio')} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); finishFromUI(); } }}>
    <header><h2><Mic size={20} />{t('Record Audio')}</h2><button autoFocus className="icon-button" disabled={state === 'saving'} aria-label={t('Close audio recorder')} onClick={finishFromUI}><X size={18} /></button></header>
    <div className={`recording-duration ${state === 'recording' ? 'is-recording' : ''}`} aria-live="off"><span />{String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}</div>
    {preview && <audio controls src={preview} aria-label={t('Recording preview')} />}
    {state === 'ready' && <p>{t('Record a voice note, listen back, then add it to this note. Maximum 20 MB.')}</p>}
    {error && <p className="recording-error" role="alert">{error}</p>}
    <div className="recording-actions">
      {state === 'ready' || state === 'preview' ? <button className="primary-button" onClick={() => void start()}>{state === 'preview' ? <RotateCcw size={16} /> : <Mic size={16} />}{state === 'preview' ? t('Record again') : t('Start recording')}</button> : state === 'recording' ? <button className="primary-button" onClick={() => void stop().catch(showError)}><Square size={14} />{t('Stop recording')}</button> : <span>{state === 'opening' ? t('Opening microphone…') : state === 'saving' ? t('Saving recording…') : t('Preparing recording…')}</span>}
      {preview && state !== 'saving' && <button className="primary-button" onClick={finishFromUI}>{t('Add recording')}</button>}
    </div>
  </section>, host);
});
