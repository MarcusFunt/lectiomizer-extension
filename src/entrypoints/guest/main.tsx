import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { canReadGuest } from '@/lib/guest';
import { GuestApp } from './GuestApp';
import '@/styles/app.css';

async function start() {
  const root = createRoot(document.getElementById('root')!);
  const tab = await browser.tabs.getCurrent().catch(() => undefined);
  const canRead = canReadGuest({
    split: browser.runtime.getManifest().incognito === 'split',
    incognitoProcess: browser.extension.inIncognitoContext === true,
    incognitoTab: tab?.incognito === true,
  });
  // This guard is checked before mounting the data reader, including when a guest URL is opened directly.
  root.render(canRead ? <GuestApp /> : <main className="m-8"><h1>Gæstevisning kræver inkognito</h1><p>Åbn gæstevisningen fra Lectiomizers login på en understøttet browser. Ingen Lectio-data er blevet hentet.</p></main>);
}

void start();
