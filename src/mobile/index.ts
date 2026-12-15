// Start-up of the phone app, before React renders: transport, storage, the
// platform host (src/lib/platform.ts) and what replaces the extension's background.
//
// Three ways to run the same build:
//  * in a browser (`npm run dev:mobile`): nothing native. Captured pages from ./fixtures,
//    localStorage, links in new tabs – like `npm run dev:app`;
//  * in the shell, loaded from the dev server: native storage, in-app browser, share sheet
//    and notifications, but still the captured pages – unless the dev server runs with
//    VITE_LECTIO=live;
//  * the bundled app: the real Lectio through native HTTP.
import { extensionTransport, lectioFetch, setLectioHttp, setTransport } from '@/lib/lectio/client';
import { setHttp } from '@/lib/http';
import { isLiveMobile, setPlatformHost } from '@/lib/platform';
import { enableAccountIsolation, setStorageBackend } from '@/lib/storage';
import { createHost } from './host';
import { createAppFetch, lectioNativeFetch } from './http';
import { handleLinks } from './links';
import { isNativeApp } from './plugins';
import { checkAfterLogin, createService, startService } from './service';
import { mobileStorage } from './storage';

export async function initMobile(): Promise<void> {
  if (!isNativeApp) return;

  // Storage first: everything below, and the app's first render, reads from it.
  const storage = mobileStorage();
  setStorageBackend(storage);
  await storage.warm().catch((error) => console.warn('Lectiomizer: kunne ikke læse indstillingerne', error));

  if (isLiveMobile) {
    enableAccountIsolation();
    // Lectio through the phone's HTTP client and cookie store, behind the same session
    // gate and login detection as the extension (extensionTransport → lectioFetch).
    setLectioHttp(lectioNativeFetch);
    setTransport(extensionTransport);
    // ibog.dk, studienet.dk, OpenAI, Lectiomizer's server: no host permissions here, so natively too.
    setHttp(createAppFetch({ lectio: lectioFetch }));
  }

  // The host needs the service to answer messages, and the service the host's login.
  let send: ReturnType<typeof createService> = async () => ({ ok: false, message: 'Appen starter stadig.' });
  const host = createHost((message) => send(message), { onLogin: checkAfterLogin });
  send = createService(host.login);
  setPlatformHost(host);
  handleLinks(host.openUrl);

  // The app uses a hash router: a notification opens its page by changing the hash.
  await startService((route) => {
    window.location.hash = route;
  }).catch((error) => console.warn('Lectiomizer: baggrundsarbejdet startede ikke', error));
}
