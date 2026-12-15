import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import '@/styles/app.css';
import { enableAccountIsolation } from '@/lib/storage';

const root = createRoot(document.getElementById('root')!);
if (browser.extension.inIncognitoContext) {
  root.render(<a className="block p-3 underline" href={browser.runtime.getURL('/guest.html')} target="_blank" rel="noopener noreferrer">Åbn gæstevisning</a>);
} else {
  enableAccountIsolation();
  void Promise.all([import('@/lib/settings'), import('./Popup')]).then(([{ SettingsProvider }, { Popup }]) => {
    root.render(<SettingsProvider><Popup /></SettingsProvider>);
  });
}