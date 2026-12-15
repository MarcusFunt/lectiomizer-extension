// What the extension's background script does (src/entrypoints/background.ts), for the
// phone app. A phone has no background script: the app answers the same messages itself
// (`send()` in src/lib/sync/hooks.ts arrives here through the platform host), and
// checks Lectio when it is opened, when the student comes back to it, and on the same
// interval as the extension while it stays on screen. Nothing runs while it is closed
// (platform.ts `can.backgroundChecks`).
import { App } from '@capacitor/app';
import { NotLoggedInError } from '@/lib/lectio/client';
import { PastTermError } from '@/lib/lectio/term';
import { readLectio } from '@/lib/sync/read';
import { markRead, runCheck, setNoticePresenter, type Reader } from '@/lib/sync/check';
import { disableFeed, enableFeed, feedReadFailed, syncFeed } from '@/lib/sync/feed';
import { SYNC_KEY, loadPrefs, nextDigestAt, typeEnabled, type SyncPrefs } from '@/lib/sync/store';
import { cancelSignIn, pasteCallback, refreshModels, signInThrough, signOut, signedOut, tokenForApp } from '@/lib/agent/session';
import { keyForApp, refreshKeyModels, removeKey, saveKey } from '@/lib/agent/api-key';
import { isLiveMobile, type PlatformHost } from '@/lib/platform';
import { extApi, getItem, onItemChange, setItem } from '@/lib/storage';
import { PENDING_KEY as WHATS_NEW_KEY } from '@/features/whatsnew/model';
import { lookAgain } from './host';
import { allowNotifications, listenForTaps, showNotices } from './notifications';
import { WebSession } from './plugins';
import { callbackFinishPattern } from './urls';

type Reply = { ok: boolean; message?: string } | unknown;

// The app page has a DOM, so Lectio is read right here (the extension's Chrome build needs an offscreen document for it).
const read: Reader = async (args) => {
  try {
    return await readLectio(args);
  } catch (error) {
    return { error: (error as Error).message, login: error instanceof NotLoggedInError, paused: error instanceof PastTermError };
  }
};

const check = (options?: { force?: boolean; onOpen?: boolean }): Promise<Reply> =>
  runCheck(read, options).catch((error: Error) => {
    console.warn('Lectiomizer: tjek fejlede', error);
    return { ok: false, message: error.message };
  });

/** After login Lectio lands on the student's forside, which closes the browser: check right away, as the background does. */
export const checkAfterLogin = () => void check({ force: true });

// ---------------------------------------------------------------- the assistant's sign-in

/**
 * Sign in with ChatGPT in the in-app browser. The extension answers as soon as the tab
 * is open and the page then follows the account's `pending` state; so does this, though
 * the sign-in itself goes on until the browser closes.
 */
function signIn(consent: boolean): Promise<Reply> {
  return new Promise((resolve) => {
    signInThrough(
      async (href, redirectUri) => {
        resolve({ ok: true, started: true });
        const result = await WebSession.open({ url: href, title: 'Log ind med ChatGPT', finishPattern: callbackFinishPattern(redirectUri) });
        return result.finished ? result.url : null;
      },
      { consent },
    ).then(resolve, (error: Error) => resolve({ ok: false, message: error.message }));
  });
}

// ---------------------------------------------------------------- messages

const ONLY_EXTENSION = (what: string): Reply => ({ ok: false, message: `${what} findes kun i Lectiomizer til browseren.` });

/** The calendar link uploads right away when it is turned on, renewed or asked to. */
async function feed(message: Record<string, unknown>): Promise<Reply> {
  const prepared = message.type === 'feed:enable' ? await enableFeed()
    : message.type === 'feed:renew' ? await disableFeed({ renew: true }) : null;
  if (prepared && !prepared.ok) return prepared;
  const result = await read({ schoolId: String(message.schoolId || ''), weekCount: 8 });
  return 'error' in result ? feedReadFailed(result.error) : syncFeed(result.weeks, Date.now(), result.feeds.assignments, { force: true, lease: result.lease });
}

export function createService(login: PlatformHost['login']): PlatformHost['send'] {
  const answer = async (message: Record<string, unknown>): Promise<Reply> => {
    switch (message?.type) {
      case 'open-login':
        await login(String(message.url || ''));
        return { ok: true };
      case 'check-now':
        return check({ force: true });
      case 'check-on-open':
      case 'check-if-due':
        return check({ onOpen: true });
      case 'mark-read':
        return markRead(message.ids as string[] | 'all');
      // Assistent (Sign in with ChatGPT, or the student's own API key): as in the extension.
      case 'chat:connect':
        return signIn(!!message.consent);
      case 'chat:cancel':
        await WebSession.close().catch(() => {});
        return cancelSignIn();
      case 'chat:callback':
        return pasteCallback(message.url);
      case 'chat:disconnect':
        return signOut();
      case 'chat:models':
        return refreshModels();
      case 'chat:token':
        return tokenForApp(!!message.force);
      case 'chat:signed-out':
        return signedOut(String(message.message || 'Log ind med ChatGPT igen.'));
      case 'chat:key-save':
        return saveKey(message);
      case 'chat:key-remove':
        return removeKey();
      case 'chat:key-models':
        return refreshKeyModels();
      case 'chat:key':
        return keyForApp();
      case 'feed:enable':
      case 'feed:renew':
      case 'feed:sync-now':
        return feed(message);
      case 'feed:disable':
        return disableFeed();
      // Not in the phone app (platform.ts `can`): Google refuses sign-in in an embedded
      // browser, and there is no local MCP server to reach from a phone.
      case 'calendar:connect':
      case 'calendar:disconnect':
      case 'calendar:sync-now':
        return ONLY_EXTENSION('Google Kalender-synkronisering');
      case 'mcp:start':
        return ONLY_EXTENSION('MCP-broen');
      // The student asks to be notified (a switch in Indstillinger): the phone's own question.
      case 'notifications:allow':
        return { ok: await allowNotifications() };
      default:
        return { ok: false, message: 'Ukendt besked' };
    }
  };
  // Like the background's reply(): a failure is an answer, not a rejected promise.
  return (message) => answer(message).catch((error: Error) => ({ ok: false, message: error.message }));
}

// ---------------------------------------------------------------- start-up

const VERSION_KEY = 'appVersion';

/** runtime.onInstalled's 'update': the app shows what is new since the version it replaced (src/features/whatsnew). */
async function noteUpdate() {
  const current: string = extApi.runtime.getManifest().version;
  const previous = await getItem<string | null>(VERSION_KEY, null);
  if (previous === current) return;
  await setItem(VERSION_KEY, current);
  // Keeps the oldest version not yet shown, so two updates before the dialog is seen show both.
  if (previous && !(await getItem<string | null>(WHATS_NEW_KEY, null))) await setItem(WHATS_NEW_KEY, previous);
}

/** Checks, notifications and the reactions to changed settings. Call once, before the app renders. */
export async function startService(navigate: (route: string) => void): Promise<void> {
  setNoticePresenter(showNotices);
  await listenForTaps(navigate).catch((error) => console.warn('Lectiomizer: notifikationer kan ikke åbnes', error));
  noteUpdate().catch(() => {});
  // The dev server's captured pages are a demo: nothing to check, and the bell shows demo notices.
  if (!isLiveMobile) return;

  let prefs = await loadPrefs();
  // Next "Din dag", so a student with the app open at that time gets it then (the extension's one-shot alarm).
  const digestTime = (p: SyncPrefs) => (typeEnabled(p, 'digest') ? nextDigestAt(p) : 0);
  let digestAt = digestTime(prefs);
  onItemChange<Partial<SyncPrefs> | undefined>(SYNC_KEY, async () => {
    const before = prefs;
    prefs = await loadPrefs();
    digestAt = digestTime(prefs);
    if (prefs.system && !before.system) allowNotifications();
  });

  // A school was just chosen (or changed): check right away.
  let school = (await getItem<{ school?: { id: string } | null } | null>('settings', null))?.school?.id;
  onItemChange<{ school?: { id: string } | null } | undefined>('settings', (settings) => {
    const next = settings?.school?.id;
    if (next === school) return;
    school = next;
    if (next) void check({ force: true });
  });

  // The extension's alarm. runCheck itself decides whether the student's interval has passed.
  setInterval(() => {
    if (document.visibilityState === 'hidden') return;
    if (digestAt && Date.now() >= digestAt) {
      digestAt = digestTime(prefs);
      void check({ force: true });
    } else void check();
  }, 60_000);

  // Back in the app: the session check and stale pages refresh, and Lectio is checked for news.
  await App.addListener('resume', () => {
    lookAgain();
    void check({ onOpen: true });
  });

  void check({ onOpen: true });
}
