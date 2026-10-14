import { useEffect, useRef, useState } from 'react';
import { Mic, Square, X, RotateCcw } from 'lucide-react';
import { t, useI18n, errorText } from '../i18n';
import { MAX_ATTACHMENT_SIZE } from '../types';
import { localInput } from '../revisions/model';
import { desktop, storage } from '../storage';

export function AudioRecorder({ onClose, onAttach }: { onClose: () => void; onAttach: (file: File) => void }) {
  useI18n();
  const [state, setState] = useState<'ready' | 'opening' | 'recording' | 'stopping' | 'preview'>('ready');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [recording, setRecording] = useState<{ blob: Blob; url: string }>();
  const stream = useRef<MediaStream | null>(null), recorder = useRef<MediaRecorder | null>(null);
  const nativeId = useRef<string | null>(null);
  const active = useRef(true), previewUrl = useRef(''), started = useRef(0);
  const release = () => { stream.current?.getTracks().forEach(track => track.stop()); stream.current = null; };
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', escape);
    return () => { active.current = false; if (nativeId.current) void storage.nativeAudio('cancel', nativeId.current).catch(() => undefined); document.removeEventListener('keydown', escape); if (recorder.current?.state !== 'inactive') recorder.current?.stop(); release(); if (previewUrl.current) URL.revokeObjectURL(previewUrl.current); };
  }, []);
  useEffect(() => {
    if (state !== 'recording') return;
    const timer = setInterval(() => { const seconds = Math.floor((Date.now() - started.current) / 1000); setElapsed(seconds); if (nativeId.current && seconds >= 1300) { setError(t('Recording reached 20 MB and stopped automatically.')); void stop(); } }, 250);
    return () => clearInterval(timer);
  }, [state]);
  const start = async () => {
    setError(''); setState('opening'); setElapsed(0);
    if (previewUrl.current) { URL.revokeObjectURL(previewUrl.current); previewUrl.current = ''; setRecording(undefined); }
    try {
      if (desktop) {
        const id = crypto.randomUUID(); nativeId.current = id;
        const result = await storage.nativeAudio('start', id);
        if (!active.current || result.status === 'cancelled') { await storage.nativeAudio('cancel', id); return; }
        started.current = Date.now(); setState('recording'); return;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('unsupported');
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) { microphone.getTracks().forEach(track => track.stop()); return; }
      stream.current = microphone;
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      const capture = new MediaRecorder(microphone, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 128000 });
      recorder.current = capture;
      const chunks: Blob[] = []; let size = 0, limited = false;
      capture.ondataavailable = event => { if (event.data.size) { if (size + event.data.size > MAX_ATTACHMENT_SIZE) { limited = true; if (capture.state === 'recording') capture.stop(); return; } chunks.push(event.data); size += event.data.size; } };
      capture.onstop = () => {
        release();
        if (!active.current || recorder.current !== capture) return;
        if (limited) setError(t('Recording reached 20 MB and stopped automatically.'));
        if (!size || size > MAX_ATTACHMENT_SIZE) { setState('ready'); setError(t(size ? 'Recording exceeds 20 MB. Try a shorter recording.' : 'No audio was recorded. Please try again.')); return; }
        const blob = new Blob(chunks, { type: capture.mimeType });
        previewUrl.current = URL.createObjectURL(blob);
        setRecording({ blob, url: previewUrl.current }); setState('preview');
      };
      capture.onerror = () => { release(); if (active.current) { setError(t('Could not record audio. Please try again.')); setState('ready'); } };
      capture.start(1000); started.current = Date.now(); setState('recording');
    } catch (failure) {
      release(); if (!active.current) return;
      if (nativeId.current) { void storage.nativeAudio('cancel', nativeId.current).catch(() => undefined); nativeId.current = null; }
      setState('ready');
      if (desktop) { setError(errorText(failure)); return; }
      setError(t(failure instanceof DOMException && failure.name === 'NotAllowedError' ? 'Microphone access was denied. Enable it in System Settings to record audio.' : 'No microphone is available, or audio recording is not supported.'));
    }
  };
  const stop = async () => {
    if (nativeId.current) {
      const id = nativeId.current; nativeId.current = null; setState('stopping');
      try {
        const result = await storage.nativeAudio('stop', id);
        if (!active.current) return;
        if (!result.data?.length) throw new Error('No audio was recorded. Please try again.');
        const blob = new Blob([new Uint8Array(result.data)], { type: 'audio/mp4' });
        previewUrl.current = URL.createObjectURL(blob); setRecording({ blob, url: previewUrl.current }); setState('preview');
      } catch (failure) { if (active.current) { setError(errorText(failure)); setState('ready'); } }
    } else if (recorder.current?.state === 'recording') { setState('stopping'); recorder.current.stop(); }
  };
  return <div className="modal-backdrop"><section className="audio-recorder" role="dialog" aria-modal="true" aria-label={t('Record Audio')}>
    <header><h2><Mic size={20} />{t('Record Audio')}</h2><button autoFocus className="icon-button" aria-label={t('Close audio recorder')} onClick={onClose}><X size={18} /></button></header>
    <div className={`recording-duration ${state === 'recording' ? 'is-recording' : ''}`} aria-live="off"><span />{String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}</div>
    {recording && <audio controls src={recording.url} aria-label={t('Recording preview')} />}
    {state === 'ready' && <p>{t('Record a voice note, listen back, then add it to this note. Maximum 20 MB.')}</p>}
    {error && <p className="recording-error" role="alert">{error}</p>}
    <div className="recording-actions">
      {state === 'ready' || state === 'preview' ? <button className="primary-button" onClick={() => void start()}>{state === 'preview' ? <RotateCcw size={16} /> : <Mic size={16} />}{state === 'preview' ? t('Record again') : t('Start recording')}</button> : state === 'recording' ? <button className="primary-button" onClick={stop}><Square size={14} />{t('Stop recording')}</button> : <span>{state === 'opening' ? t('Opening microphone…') : t('Preparing recording…')}</span>}
      {recording && <button className="primary-button" onClick={() => { const suffix = recording.blob.type.includes('mp4') ? 'm4a' : recording.blob.type.includes('ogg') ? 'ogg' : 'webm'; onAttach(new File([recording.blob], `${t('Recording')} ${localInput(Date.now()).replace('T', ' ').replace(/:/g, '-')}.${suffix}`, { type: recording.blob.type })); }}>{t('Add recording')}</button>}
    </div>
  </section></div>;
}
