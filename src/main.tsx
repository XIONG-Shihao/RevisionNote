import { isTauri } from '@tauri-apps/api/core';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './drawing/markup.css';
import './drawing/mac-palette.css';
import './drawing/inline-markup.css';
import './revisions/revisions.css';
import './themes.css';
import './revisions/revision-status.css';
import './header.css';

async function start() {
  if (!isTauri() && import.meta.env.VITE_BROWSER_TEST !== 'true') {
    const { t } = await import('./i18n');
    document.getElementById('root')!.textContent = t('Open Revision Notes.app to use your notes.');
    return;
  }
  if (import.meta.env.VITE_NATIVE_BENCHMARK === 'true') {
    const { installNativeBenchmark } = await import('./nativeBenchmark');
    await installNativeBenchmark();
  }
  const { default: App } = await import('./App');
  createRoot(document.getElementById('root')!).render(<App />);
}
void start();

import "./layout.css";
