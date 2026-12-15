// Background: opens the app tab, closes the Lectio login tab once signed in,
// and runs the periodic Lectio check (notifications + Google Calendar).
import { appRoute } from '@/lib/lectio/paths';
import { NotLoggedInError } from '@/lib/lectio/client';
import { readLectio } from '@/lib/sync/read';
import { PastTermError } from '@/lib/lectio/term';
import { markRead, noticeFor, runCheck, updateBadge, type Reader } from '@/lib/sync/check';
import { connectGoogle, disconnectGoogle, syncToGoogle } from '@/lib/sync/calendar';
import { disableFeed, enableFeed, feedReadFailed, syncFeed } from '@/lib/sync/feed';
import { intervalOf, loadPrefs, nextDigestAt, SYNC_KEY, typeEnabled } from '@/lib/sync/store';
import { cancelSignIn, onTabRemoved, onTabUpdated, pasteCallback, refreshModels, signOut, signedOut, startSignIn, tokenForApp } from '@/lib/agent/session';
import { keyForApp, refreshKeyModels, removeKey, saveKey } from '@/lib/agent/api-key';
import { deviceLease, invalidateOwner } from '@/lib/lectio/device-account';
import { enableAccountIsolation, onItemChange } from '@/lib/storage';
import { BRIDGE_KEY, loadBridge, startBridge, type BridgeRunner } from '@/lib/agent/bridge';
import { runToolHere } from '@/lib/agent/run-tool';
import { getItem, setItem } from '@/lib/storage';
import { PENDING_KEY as WHATS_NEW_KEY } from '@/features/whatsnew/model';
import { INSTALLED_KEY } from '@/features/rate/model';
import { POPUP_PATH, usesPopup } from './popup/model';
import { isLectioUrl, isLoginPage, TAKEOVER_RULE_ID, takeoverRule } from '@/lib/takeover';
import { countInstall } from '@/lib/install-ping';

const APP_PATH = '/app.html';
const ALARM = 'lectio-check';
const BRIDGE_ALARM = 'mcp-bridge';
/** One-shot alarm at the chosen "Din dag" time, so the digest doesn't wait for a long interval. */
const DIGEST_ALARM = 'lectio-digest';
const loginTabs = new Set<number>();

async function openApp(route = '', { check = false } = {}) {
  const url = browser.runtime.getURL(APP_PATH as any);
  const target = route ? `${url}#${route}` : url;
  const [existing] = await browser.tabs.query({ url: `${url}*` });
  if (existing?.id != null) {
    await browser.tabs.update(existing.id, { active: true, ...(route ? { url: target } : {}) });
    if (existing.windowId != null) await browser.windows.update(existing.windowId, { focused: true });
    if (check) runCheck(read, { onOpen: true }).catch((e) => console.warn('Lectiomizer: tjek fejlede', e));
    return existing;
  }
  return browser.tabs.create({ url: target });
}

// ---------------------------------------------------------------- reading
// Readers need DOMParser. Firefox's background page has one; Chrome's service
// worker doesn't, so there we parse in an offscreen document.
const direct: Reader = async (args) => {
  try {
    return await readLectio(args);
  } catch (error) {
    return { error: (error as Error).message, login: error instanceof NotLoggedInError, paused: error instanceof PastTermError };
  }
};

let creating: Promise<void> | null = null;
async function ensureOffscreen() {
  const offscreen = (globalThis as any).chrome?.offscreen;
  if (await offscreen.hasDocument?.()) return;
  creating ??= offscreen
    .createDocument({ url: 'offscreen.html', reasons: ['DOM_PARSER'], justification: 'Læser Lectio-sider for at finde nye beskeder og skemaændringer.' })
    .catch((e: Error) => {
      if (!/single offscreen/i.test(e.message)) throw e;
    })
    .finally(() => {
      creating = null;
    });
  await creating;
}
const viaOffscreen: Reader = async (args) => {
  await ensureOffscreen();
  return browser.runtime.sendMessage({ target: 'offscreen', type: 'read', ...args });
};
const read: Reader = typeof DOMParser !== 'undefined' ? direct : viaOffscreen;

// MCP bridge: tool calls from a local MCP client, run with the Lectio session.
const runTool: BridgeRunner =
  typeof DOMParser !== 'undefined'
    ? (call) => runToolHere(call.name, call.arguments)
    : async (call) => {
        await ensureOffscreen();
        return browser.runtime.sendMessage({ target: 'offscreen', type: 'tool', name: call.name, args: call.arguments });
      };
async function bridge() {
  const { enabled } = await loadBridge();
  // While it's on, a once-a-minute alarm finds a server that starts later.
  if (enabled) {
    if (!(await browser.alarms.get(BRIDGE_ALARM))) await browser.alarms.create(BRIDGE_ALARM, { periodInMinutes: 1 });
  } else await browser.alarms.clear(BRIDGE_ALARM);
  await startBridge(runTool).catch((e) => console.warn('Lectiomizer: MCP-bro fejlede', e));
}

async function scheduleAlarm() {
  const prefs = await loadPrefs();
  const period = intervalOf(prefs).minutes;
  const existing = await browser.alarms.get(ALARM);
  if (existing?.periodInMinutes !== period) await browser.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: period });
  if (!typeEnabled(prefs, 'digest')) {
    await browser.alarms.clear(DIGEST_ALARM);
    return;
  }
  const when = nextDigestAt(prefs);
  if ((await browser.alarms.get(DIGEST_ALARM))?.scheduledTime !== when) await browser.alarms.create(DIGEST_ALARM, { when });
}

/** Attach the popup when it's turned on and a school is chosen; otherwise the button opens the app. */
async function syncToolbarPopup() {
  const action = (browser as any).action ?? (browser as any).browserAction;
  const settings = await getItem<Parameters<typeof usesPopup>[0]>('settings', null);
  try {
    await action?.setPopup({ popup: usesPopup(settings) ? POPUP_PATH : '' });
  } catch (e) {
    console.warn('Lectiomizer: kunne ikke sætte popup', e);
  }
}

// ---------------------------------------------------------------- "Åbn Lectiomizer i stedet for Lectio"
// A declarativeNetRequest session rule redirects the front door to the app (src/lib/takeover.ts).
// Tabs that have finished loading a Lectio page other than a login page, and the app's own
// login tab, are excluded, so clicking around in Lectio stays there. The list is kept in
// session storage, so it survives the background going to sleep.
const SEEN_KEY = 'lectioSeenTabs';
let seenTabs: Promise<Set<number>> | null = null;
const seen = () =>
  (seenTabs ??= browser.storage.session
    .get(SEEN_KEY)
    .then((r) => new Set<number>((r[SEEN_KEY] as number[] | undefined) ?? []))
    .catch(() => new Set<number>()));
async function setSeen(tabId: number, on: boolean) {
  const tabs = await seen();
  if (tabs.has(tabId) === on) return;
  if (on) tabs.add(tabId);
  else tabs.delete(tabId);
  await browser.storage.session.set({ [SEEN_KEY]: [...tabs] }).catch(() => {});
  await syncTakeoverRule();
}

/** One sync at a time, so a slow one can't overwrite a newer exclusion list. */
let ruleSync: Promise<void> = Promise.resolve();
function syncTakeoverRule() {
  ruleSync = ruleSync.then(async () => {
    const dnr = (browser as any).declarativeNetRequest;
    if (!dnr) return;
    const settings = await getItem<{ school?: { id: string } | null; openInsteadOfLectio?: boolean } | null>('settings', null);
    const school = settings?.openInsteadOfLectio ? settings.school?.id : null;
    const addRules = school ? [takeoverRule(school, [...(await seen())], APP_PATH)] : [];
    await dnr.updateSessionRules({ removeRuleIds: [TAKEOVER_RULE_ID], addRules });
  }).catch((e) => console.warn('Lectiomizer: kunne ikke opdatere omdirigeringen', e));
  return ruleSync;
}

export default defineBackground(() => {
  // Chrome's split incognito isolates Lectio cookies, but extension settings are shared.
  // Never run the normal background here, even if the personal profile has sync enabled.
  if (browser.extension.inIncognitoContext) {
    browser.action?.onClicked.addListener((tab) => {
      if (tab.incognito && tab.windowId != null) {
        void browser.tabs.create({ windowId: tab.windowId, url: browser.runtime.getURL('/guest.html') }).catch(() => {});
      }
    });
    return;
  }
  enableAccountIsolation();
  browser.action?.onClicked.addListener(() => {
    openApp('', { check: true });
  });
  (browser as any).browserAction?.onClicked.addListener(() => openApp('', { check: true }));
  // Toolbar popup (Indstillinger → Udseende). While a popup is attached, onClicked doesn't
  // fire; the popup's "Åbn Lectiomizer" and deep links come back here as 'open-app'.
  syncToolbarPopup();
  syncTakeoverRule();
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) {
      syncToolbarPopup();
      syncTakeoverRule();
    }
  });
  browser.runtime.onMessage.addListener((message: any, sender, sendResponse) => {
    if (message?.type !== 'open-app' || sender.id !== browser.runtime.id || sender.tab?.url?.startsWith('http')) return;
    openApp(typeof message.route === 'string' ? message.route : '', { check: true }).then(
      () => sendResponse({ ok: true }),
      (e: Error) => sendResponse({ ok: false, message: e.message }),
    );
    return true;
  });

  browser.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
    if (reason === 'install') {
      setItem(INSTALLED_KEY, Date.now()).catch(() => {}); // the review ask waits two days from here (src/features/rate)
      openApp();
      countInstall(); // one anonymous +1 for the website's install count (src/lib/install-ping.ts)
    }
    // The app shows what's new since this version (src/features/whatsnew). Keeps the oldest
    // version not yet shown, so two updates before the app is opened show both.
    if (reason === 'update' && previousVersion) {
      getItem<string | null>(WHATS_NEW_KEY, null).then((since) => (since ? undefined : setItem(WHATS_NEW_KEY, previousVersion))).catch(() => {});
    }
    scheduleAlarm();
  });
  browser.runtime.onStartup.addListener(() => {
    bridge();
    scheduleAlarm();
    updateBadge();
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) runCheck(read).catch((e) => console.warn('Lectiomizer: tjek fejlede', e));
    if (alarm.name === BRIDGE_ALARM) bridge();
    if (alarm.name === DIGEST_ALARM) {
      runCheck(read, { force: true }).catch((e) => console.warn('Lectiomizer: tjek fejlede', e));
      scheduleAlarm();
    }
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    // A school was just chosen (or changed): check right away.
    if (changes.settings && (changes.settings.newValue as any)?.school?.id !== (changes.settings.oldValue as any)?.school?.id) runCheck(read, { force: true });
  });

  onItemChange(SYNC_KEY, () => { void scheduleAlarm(); });
  onItemChange(BRIDGE_KEY, () => { void bridge(); });

  // sendResponse + `return true` works in both Chrome and Firefox.
  browser.runtime.onMessage.addListener((message: any, sender, sendResponse) => {
    if (message?.target === 'offscreen') return; // meant for the offscreen document
    if (sender.id !== browser.runtime.id || sender.tab?.url?.startsWith('http')) return;
    const reply = (p: Promise<unknown>) => {
      p.then(sendResponse, (e: Error) => sendResponse({ ok: false, message: e.message }));
      return true;
    };
    switch (message?.type) {
      case 'open-login':
        browser.tabs.create({ url: message.url }).then((tab) => {
          if (tab.id == null) return;
          loginTabs.add(tab.id);
          setSeen(tab.id, true); // the login must land on Lectio's forside, which closes the tab
        });
        return;
      case 'check-now':
        return reply(runCheck(read, { force: true }));
      case 'check-on-open':
      case 'check-if-due':
        return reply(runCheck(read, { onOpen: true }));
      case 'mark-read':
        return reply(markRead(message.ids));
      case 'calendar:connect':
        return reply(connectGoogle().then(async (r) => (r.ok ? (runCheck(read, { force: true }), r) : r)));
      case 'calendar:disconnect':
        return reply(disconnectGoogle());
      // Assistent (Sign in with ChatGPT). Only the background refreshes tokens.
      case 'chat:connect':
        return reply(startSignIn({ openerTabId: sender.tab?.id ?? null, consent: !!message.consent }));
      case 'chat:cancel':
        return reply(cancelSignIn());
      case 'chat:callback':
        return reply(pasteCallback(message.url));
      case 'chat:disconnect':
        return reply(signOut());
      case 'chat:models':
        return reply(refreshModels());
      case 'chat:token':
        return reply(tokenForApp(!!message.force));
      case 'chat:signed-out':
        return reply(signedOut(String(message.message || 'Log ind med ChatGPT igen.')));
      // Assistent with the student's own API key (src/lib/agent/api-key.ts).
      case 'chat:key-save':
        return reply(saveKey(message));
      case 'chat:key-remove':
        return reply(removeKey());
      case 'chat:key-models':
        return reply(refreshKeyModels());
      case 'chat:key':
        return reply(keyForApp());
      case 'mcp:start':
        bridge();
        return reply(Promise.resolve({ ok: true }));
      case 'calendar:sync-now':
        return reply(
          read({ schoolId: message.schoolId, weekCount: 8 }).then((r) => ('error' in r ? { ok: false, message: r.error } : syncToGoogle(r.weeks, Date.now(), r.feeds.assignments, r.lease))),
        );
      // Calendar link (src/lib/sync/feed.ts): turning it on or renewing it uploads right away.
      case 'feed:enable':
      case 'feed:renew':
      case 'feed:sync-now':
        return reply(
          (message.type === 'feed:enable' ? enableFeed() : message.type === 'feed:renew' ? disableFeed({ renew: true }) : Promise.resolve())
            .then((prepared) => prepared && !prepared.ok ? { error: prepared.message || 'Kalenderlinket kunne ikke klargøres.' } : read({ schoolId: message.schoolId, weekCount: 8 }))
            .then((r) => ('error' in r ? feedReadFailed(r.error) : syncFeed(r.weeks, Date.now(), r.feeds.assignments, { force: true, lease: r.lease }))),
        );
      case 'feed:disable':
        return reply(disableFeed());
    }
  });

  browser.notifications?.onClicked.addListener(async (id) => {
    const notice = await noticeFor(id);
    const route = notice ? appRoute(notice.item?.href || notice.lesson?.href) : null;
    if (notice) await markRead([notice.id]);
    await openApp(route || (id === 'lx:summary' ? '/?notifications=1' : ''));
    browser.notifications.clear(id);
  });

  // Lectio tabs already open when the extension is installed, updated or reloaded stay on Lectio.
  // Only then: Chrome wakes the service worker for every tab event, and a query here on each wake
  // would mark the very tab that is opening Lectio as seen before it can be taken over.
  browser.runtime.onInstalled.addListener(() => {
    browser.tabs
      .query({ url: ['https://www.lectio.dk/*', 'https://lectio.dk/*'] })
      .then((tabs) => Promise.all(tabs.map((t) => (t.id != null && t.status === 'complete' && t.url && !isLoginPage(t.url) ? setSeen(t.id, true) : undefined))))
      .catch(() => {});
  });
  // After login Lectio lands on the student's forside; that's our cue.
  browser.tabs.onUpdated.addListener(async (tabId, info, tab) => {
    const logout = info.url?.match(/^https:\/\/(?:www\.)?lectio\.dk\/lectio\/(\d+)\/logout\.aspx(?:[?#]|$)/i);
    if (logout) {
      const lease = await deviceLease();
      if (lease?.school === logout[1]) await invalidateOwner(lease);
    }
    onTabUpdated(tabId, info).catch(() => {});
    // A Lectio page (not a login page) has loaded: from now on this tab stays on Lectio.
    if (info.status === 'complete' && tab?.url && isLectioUrl(tab.url) && !isLoginPage(tab.url)) setSeen(tabId, true).catch(() => {});
    if (!loginTabs.has(tabId) || !info.url) return;
    if (/^https:\/\/(www\.)?lectio\.dk\/lectio\/\d+\/forside\.aspx/i.test(info.url)) {
      loginTabs.delete(tabId);
      await openApp();
      browser.tabs.remove(tabId).catch(() => {});
      runCheck(read, { force: true });
    }
  });
  browser.tabs.onRemoved.addListener((tabId) => {
    loginTabs.delete(tabId);
    setSeen(tabId, false).catch(() => {});
    onTabRemoved(tabId).catch(() => {});
  });

  scheduleAlarm();
  bridge();
});
