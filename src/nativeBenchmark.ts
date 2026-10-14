// This module is omitted from normal builds and never opens a network port.
import { invoke } from '@tauri-apps/api/core';
export async function installNativeBenchmark() {
  localStorage.setItem('revision-notes-language', 'en');
  localStorage.setItem('revision-notes-zoom', '100');
  Date.now = () => 1791950400000;
  const { storage } = await import('./storage');
  let inputStart: number | undefined;
  document.addEventListener('beforeinput', event => {
    if ((event.target as Element)?.closest('.tiptap')) inputStart = performance.now();
  }, true);
  const save = storage.save.bind(storage);
  storage.save = async note => {
    const input = inputStart; inputStart = undefined;
    const start = performance.now();
    await save(note);
    const saved = performance.now();
    // Observe the next paint without holding up the real save queue.
    void new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))).then(() => invoke('benchmark_measure', { kind:'frontend_save', metrics:{ noteId:note.id, inputToSavedMs:input === undefined ? null : saved-input, ipcRoundTripMs:saved-start, inputToPaintMs:input === undefined ? null : performance.now()-input } }));
  };
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled || !document.querySelector('.tiptap[data-note-id="large"]') || document.querySelectorAll('.revision-outline').length !== 333) return;
    scheduled = true; observer.disconnect();
    void document.fonts.ready.then(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))).then(() => invoke('benchmark_ready', { metrics:{ webReadyMs:performance.now(), devicePixelRatio:devicePixelRatio, width:innerWidth, height:innerHeight } }));
  });
  observer.observe(document.body, { childList:true, subtree:true });
}
