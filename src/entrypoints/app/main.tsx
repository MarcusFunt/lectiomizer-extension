import { createRoot } from 'react-dom/client';
import '@/styles/app.css';

const api = (globalThis as typeof globalThis & { chrome?: { runtime?: { id?: string; getURL(path: string): string }; extension?: { inIncognitoContext?: boolean } } }).chrome;
if (api?.runtime?.id && api.extension?.inIncognitoContext) {
  // The personal app must not mount in a private window: extension storage is shared.
  location.replace(api.runtime.getURL('guest.html'));
} else {
  void import('@/app/App').then(({ App }) => createRoot(document.getElementById('root')!).render(<App />));
}