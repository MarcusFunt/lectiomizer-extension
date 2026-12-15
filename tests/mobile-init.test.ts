// @vitest-environment jsdom
// The phone app's start-up (src/mobile) end to end against stand-ins for the native
// plugins: what the shared code then does through them – Lectio requests and login
// detection, storage, permissions, links, the in-app browser and the messages the
// extension would send to its background script.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => {
  const prefs = new Map<string, string>();
  const files = new Map<string, string>();
  const state = {
    prefs,
    files,
    /** Answers CapacitorHttp.request; set per test. */
    http: (async () => ({ status: 200, url: '', headers: {}, data: '' })) as (options: any) => Promise<any>,
    requests: [] as any[],
    /** Answers WebSession.open; set per test. */
    browser: (async (options: any) => ({ finished: false, url: options.url })) as (options: any) => Promise<{ finished: boolean; url: string }>,
    opened: [] as any[],
    permission: 'prompt',
    scheduled: [] as any[],
    asked: 0,
    listeners: {} as Record<string, Function>,
  };
  return state;
});

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
  registerPlugin: (name: string) =>
    name === 'WebSession'
      ? {
          open: (options: any) => {
            native.opened.push(options);
            return native.browser(options);
          },
          close: async () => {},
          clearCookies: async () => {},
        }
      : {},
  CapacitorHttp: {
    request: (options: any) => {
      native.requests.push(options);
      return native.http(options);
    },
  },
}));
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: native.prefs.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void native.prefs.set(key, value),
    remove: async ({ key }: { key: string }) => void native.prefs.delete(key),
    keys: async () => ({ keys: [...native.prefs.keys()] }),
  },
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Library: 'LIBRARY', Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    readFile: async ({ path }: { path: string }) => {
      if (!native.files.has(path)) throw new Error('File does not exist');
      return { data: native.files.get(path) };
    },
    writeFile: async ({ path, data }: { path: string; data: string }) => {
      native.files.set(path, data);
      return { uri: `file:///cache/${path}` };
    },
    deleteFile: async ({ path }: { path: string }) => void native.files.delete(path),
    rmdir: async () => {},
    readdir: async ({ path }: { path: string }) => ({ files: [...native.files.keys()].filter((p) => p.startsWith(`${path}/`)).map((p) => ({ name: p.slice(path.length + 1) })) }),
  },
}));
vi.mock('@capacitor/app', () => ({ App: { addListener: async (event: string, listener: Function) => void (native.listeners[event] = listener) } }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: native.permission }),
    requestPermissions: async () => {
      native.asked++;
      native.permission = 'granted';
      return { display: 'granted' };
    },
    createChannel: async () => {},
    schedule: async ({ notifications }: { notifications: any[] }) => void native.scheduled.push(...notifications),
    addListener: async (event: string, listener: Function) => void (native.listeners[event] = listener),
  },
}));
const shared: any[] = [];
vi.mock('@capacitor/share', () => ({ Share: { share: async (options: any) => void shared.push(options) } }));
vi.mock('@capacitor/haptics', () => ({ Haptics: { impact: async () => {}, notification: async () => {} }, ImpactStyle: { Light: 'LIGHT' }, NotificationType: { Success: 'SUCCESS', Warning: 'WARNING' } }));

const school = 'https://www.lectio.dk/lectio/123/';
const base64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');
const page = (url: string, body: string, status = 200) => ({ status, url, headers: { 'content-type': 'text/html; charset=utf-8' }, data: base64(`<html><body>${body}</body></html>`) });
const signedInPage = (url: string, body = '') => page(url, `<meta name="msapplication-starturl" content="SkemaNy.aspx?type=elev&elevid=42"><a href="/lectio/123/logout.aspx">Log ud</a><form id="aspnetForm" action="./side.aspx"><input name="__VIEWSTATE" value="v"><textarea name="tekst">gammel</textarea></form>${body}`);
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

type Client = typeof import('@/lib/lectio/client');
let client: Client;
let storage: typeof import('@/lib/storage');
let platform: typeof import('@/lib/platform');

beforeAll(async () => {
  vi.stubEnv('MODE', 'mobile');
  vi.stubEnv('VITE_LECTIO', 'live');
  // What the shell's bridge defines before any script runs.
  (globalThis as any).Capacitor = { isNativePlatform: () => true };
  native.prefs.set('settings', JSON.stringify({ theme: 'dark' }));
  const { initMobile } = await import('@/mobile');
  await initMobile();
  client = await import('@/lib/lectio/client');
  storage = await import('@/lib/storage');
  platform = await import('@/lib/platform');
});
afterAll(() => {
  vi.unstubAllEnvs();
  delete (globalThis as any).Capacitor;
});
beforeEach(async () => {
  const { bindOwner } = await import('@/lib/lectio/device-account');
  await bindOwner({ school: '123', student: '42' }, true);
  native.requests.length = 0;
  native.opened.length = 0;
  native.http = async (options) => signedInPage(options.url);
  native.browser = async (options) => ({ finished: false, url: options.url });
});

describe('start-up', () => {
  it('is the real app: live Lectio, a platform host, no demo school', () => {
    expect(platform.isMobile).toBe(true);
    expect(platform.isLiveMobile).toBe(true);
    expect(platform.platformHost()).not.toBeNull();
    expect(storage.isExtension).toBe(true);
    expect(client.isFixtureMode()).toBe(false);
  });

  it('has read the stored settings before the first render', async () => {
    expect(await storage.getItem('settings', null)).toEqual({ theme: 'dark' });
  });
});

describe('storage', () => {
  it('keeps settings in the preferences and caches in files, never in localStorage', async () => {
    await storage.setItem('sync', { interval: 15 });
    await storage.setItem('offline-page:123:abc', { url: 'u', html: '<p>æ</p>' });
    expect(JSON.parse(native.prefs.get('account:v1:123:42:sync')!)).toEqual({ interval: 15 });
    expect(JSON.parse(native.files.get('store/account%3Av1%3A123%3A42%3Aoffline-page%3A123%3Aabc.json')!)).toEqual({ url: 'u', html: '<p>æ</p>' });
    expect(Object.keys(localStorage).filter((k) => k.startsWith('lx:'))).toEqual([]);
    expect(await storage.getItem('offline-page:123:abc', null)).toEqual({ url: 'u', html: '<p>æ</p>' });
    expect(await storage.itemKeys('offline-page:')).toEqual(['offline-page:123:abc']);
    await storage.removeItems(['offline-page:123:abc']);
    expect(await storage.getItem('offline-page:123:abc', 'væk')).toBe('væk');
  });

  it('tells onItemChange listeners, as extension storage does', async () => {
    const seen: unknown[] = [];
    const off = storage.onItemChange('home-layout', (value) => seen.push(value));
    await storage.setItem('home-layout', ['a']);
    await storage.setItem('other', 1);
    await tick();
    off();
    await storage.setItem('home-layout', ['b']);
    await tick();
    expect(seen).toEqual([['a']]);
  });
});

describe('Lectio through native HTTP', () => {
  it('loads a page with the address it ended on', async () => {
    native.http = async () => signedInPage(`${school}SkemaNy.aspx?week=502026`, '<h1>Skema</h1>');
    const doc = await client.getPage(`${school}SkemaNy.aspx`);
    expect(doc.URL).toBe(`${school}SkemaNy.aspx?week=502026`);
    expect(doc.querySelector('h1')?.textContent).toBe('Skema');
    const [request] = native.requests;
    expect(request).toMatchObject({ url: `${school}SkemaNy.aspx`, method: 'GET', responseType: 'arraybuffer', disableRedirects: false });
    expect(request.headers['User-Agent']).toBe(navigator.userAgent);
    expect(request).not.toHaveProperty('data');
  });

  it('knows a redirect to Lectio\'s login page as logged out', async () => {
    native.http = async () => page(`${school}login.aspx?prevurl=forside.aspx`, '<input type="password">');
    await expect(client.getPage(`${school}forside.aspx`)).rejects.toBeInstanceOf(client.NotLoggedInError);
  });

  it('knows a redirect on to UniLogin as logged out, by asking the forside without following', async () => {
    native.http = async (options) => (options.disableRedirects ? { status: 302, url: options.url, headers: { location: 'https://broker.unilogin.dk/auth' }, data: '' } : page('https://broker.unilogin.dk/auth/realms/broker', '<div id="app"></div>'));
    await expect(client.getPage(`${school}SkemaNy.aspx`)).rejects.toBeInstanceOf(client.NotLoggedInError);
    expect(native.requests.at(-1)).toMatchObject({ url: `${school}forside.aspx`, disableRedirects: true });
  });

  it('fails like the network, not as logged out, when the student is signed in after all', async () => {
    native.http = async (options) => (options.disableRedirects ? signedInPage(options.url) : page('https://elsewhere.example/', 'x'));
    await expect(client.getPage(`${school}SkemaNy.aspx`)).rejects.toBeInstanceOf(TypeError);
  });

  it('fails as unreachable when the phone is offline', async () => {
    native.http = async () => {
      throw new Error('The Internet connection appears to be offline.');
    };
    const { isUnreachable } = await import('@/lib/lectio/offline');
    const error = await client.getPage(`${school}forside.aspx`).catch((e) => e);
    expect(error).toBeInstanceOf(TypeError);
    expect(isUnreachable(error)).toBe(true);
  });

  it('answers a server error as one', async () => {
    native.http = async (options) => page(options.url, 'fejl', 500);
    await expect(client.getPage(`${school}forside.aspx`)).rejects.toMatchObject({ name: 'LectioHttpError', status: 500 });
  });

  it('posts a form back as a browser would', async () => {
    const doc = await client.getPage(`${school}side.aspx`);
    native.requests.length = 0;
    await client.postback(doc, { target: 'm$Content$gem', fields: { tekst: 'blå bær' } });
    const request = native.requests.at(-1)!;
    expect(request).toMatchObject({ url: `${school}side.aspx`, method: 'POST' });
    expect(request.headers['Content-Type']).toBe('application/x-www-form-urlencoded;charset=UTF-8');
    expect(request).not.toHaveProperty('dataType');
    expect(Object.fromEntries(new URLSearchParams(request.data))).toEqual({ __VIEWSTATE: 'v', tekst: 'blå bær', __EVENTTARGET: 'm$Content$gem', __EVENTARGUMENT: '' });
  });

  it('downloads a file as its bytes', async () => {
    const bytes = Uint8Array.from([80, 75, 3, 4, 0, 255, 128]);
    native.http = async (options) => ({ status: 200, url: options.url, headers: { 'Content-Type': 'application/octet-stream' }, data: Buffer.from(bytes).toString('base64') });
    const blob = await client.fetchFile(`${school}dokumenthent.aspx?documentid=1`);
    expect(blob.size).toBe(bytes.length);
  });

  it('reads Lectio\'s JSON answers, which the phone hands over parsed', async () => {
    native.http = async (options) => ({ status: 200, url: options.url, headers: { 'content-type': 'application/json' }, data: [{ id: 1, navn: 'Blå' }] });
    expect(JSON.parse(await client.getText(`${school}cache/DropDown.aspx?type=x`))).toEqual([{ id: 1, navn: 'Blå' }]);
  });

  it('gets the list of schools through the gate too', async () => {
    native.http = async (options) => page(options.url, '<a href="/lectio/123/default.aspx">Demo Gymnasium</a><a href="/lectio/7/default.aspx">Andet Gymnasium</a>');
    const { fetchSchools } = await import('@/lib/lectio/schools');
    expect(await fetchSchools()).toEqual([{ id: '7', name: 'Andet Gymnasium' }, { id: '123', name: 'Demo Gymnasium' }]);
    expect(native.requests[0].url).toBe('https://www.lectio.dk/lectio/login_list.aspx?showall=1');
  });
});

describe('other sites', () => {
  it('reaches them through native HTTP, without CORS', async () => {
    native.http = async (options) => ({ status: 200, url: options.url, headers: { 'content-type': 'application/json' }, data: { bucket: { results: [{ title: 'Romantikken', uri: '/dansk/romantikken', category: 'Dansk' }] } } });
    const { searchStudienet } = await import('@/lib/studienet');
    const found = await searchStudienet('romantikken', 4);
    expect(found.articles[0]).toMatchObject({ title: 'Romantikken', url: 'https://www.studienet.dk/dansk/romantikken' });
    expect(native.requests[0].url).toContain('https://www.studienet.dk/api/content/s?');
  });
});

describe('permissions', () => {
  it('sends nothing to the ratings server before the student has said yes in a click', async () => {
    const votes = await import('@/lib/votes');
    expect(await votes.hasVotesPermissions()).toBe(false);
    expect(await votes.requestVotesPermissions()).toBe(true);
    expect(await votes.hasVotesPermissions()).toBe(true);
    expect(JSON.parse(native.prefs.get('grantedHosts')!)).toEqual(votes.VOTES_ORIGINS);
  });

  it('asks the same of studienet and iBøger', async () => {
    const studienet = await import('@/lib/studienet');
    const ibog = await import('@/lib/ibog/client');
    expect(await studienet.hasStudienetAccess()).toBe(false);
    expect(await ibog.hasIbogAccess()).toBe(false);
    expect(await ibog.hasIbogAccess([ibog.originFor('matb.systime.dk')])).toBe(false);
    await studienet.requestStudienetAccess();
    await ibog.requestIbogAccess();
    expect(await studienet.hasStudienetAccess()).toBe(true);
    expect(await ibog.hasIbogAccess()).toBe(true);
    expect(await ibog.hasIbogAccess([ibog.originFor('matb.systime.dk')])).toBe(true);
  });
});

describe('the platform host', () => {
  const host = () => platform.platformHost()!;

  it('shows a Lectio page in the in-app browser with the student\'s cookies', async () => {
    await host().openUrl(`${school}forside.aspx?lectiomizer=fra`);
    expect(native.opened).toEqual([{ url: `${school}forside.aspx?lectiomizer=fra`, cookieDomains: ['lectio.dk'] }]);
  });

  it('shows any other page without cookies', async () => {
    await host().openUrl('https://www.studienet.dk/s?q=x');
    expect(native.opened).toEqual([{ url: 'https://www.studienet.dk/s?q=x' }]);
  });

  it('holds the app\'s own requests while a Lectio page is open in the browser', async () => {
    let close!: () => void;
    native.browser = (options) => new Promise((resolve) => (close = () => resolve({ finished: false, url: options.url })));
    const showing = host().openUrl(`${school}forside.aspx`);
    await tick(20);
    const loading = client.lectioFetch(`${school}SkemaNy.aspx`);
    await tick(150);
    expect(native.requests).toHaveLength(0);
    close();
    await showing;
    await loading;
    expect(native.requests).toHaveLength(1);
  });

  it('logs in: finished on the forside, and the app is told to look again', async () => {
    native.browser = async () => ({ finished: true, url: `${school}forside.aspx` });
    const looked: string[] = [];
    const note = (event: Event) => looked.push(event.type);
    window.addEventListener('focus', note);
    document.addEventListener('visibilitychange', note);
    expect(await host().login(`${school}login.aspx`)).toBe(true);
    window.removeEventListener('focus', note);
    document.removeEventListener('visibilitychange', note);
    expect(looked).toEqual(['visibilitychange', 'focus']);
    const [opened] = native.opened;
    expect(opened).toMatchObject({ url: `${school}login.aspx`, cookieDomains: ['lectio.dk'] });
    expect(new RegExp(opened.finishPattern, 'i').test(`${school}forside.aspx`)).toBe(true);
    expect(new RegExp(opened.finishPattern, 'i').test(`${school}login.aspx?prevurl=forside.aspx`)).toBe(false);
  });

  it('does not count a login the student closed on the login page', async () => {
    native.browser = async () => ({ finished: false, url: 'https://broker.unilogin.dk/auth' });
    expect(await host().login(`${school}login.aspx`)).toBe(false);
  });

  it('hands a file to the share sheet', async () => {
    await host().saveFile(new Blob(['BEGIN:VCALENDAR'], { type: 'text/calendar' }), 'Skema uge 50/51.ics');
    expect(native.files.get('share/Skema uge 50_51.ics')).toBe(base64('BEGIN:VCALENDAR'));
    expect(shared.at(-1)).toMatchObject({ files: ['file:///cache/share/Skema uge 50_51.ics'] });
  });
});

describe('links', () => {
  const click = (html: string) => {
    document.body.innerHTML = html;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.body.querySelector('a')!.firstChild!.parentElement!.dispatchEvent(event);
    return event;
  };

  it('opens a link out of the app in the in-app browser', async () => {
    const event = click(`<a href="${school}forside.aspx" target="_blank"><span>Åbn i Lectio</span></a>`);
    expect(event.defaultPrevented).toBe(true);
    await tick(20);
    expect(native.opened).toEqual([{ url: `${school}forside.aspx`, cookieDomains: ['lectio.dk'] }]);
  });

  it('leaves the app\'s own routes and what a page already handled', async () => {
    expect(click('<a href="#/schedule">Skema</a>').defaultPrevented).toBe(false);
    document.body.innerHTML = '<a href="https://example.com/">x</a>';
    document.body.querySelector('a')!.addEventListener('click', (e) => e.preventDefault());
    document.body.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await tick(20);
    expect(native.opened).toEqual([]);
  });

  it('sends window.open the same way', async () => {
    expect(window.open('https://example.com/side', '_blank')).toBeNull();
    await tick(20);
    expect(native.opened).toEqual([{ url: 'https://example.com/side' }]);
  });
});

describe('what the extension asks its background script', () => {
  let send: typeof import('@/lib/sync/hooks').send;
  beforeAll(async () => {
    ({ send } = await import('@/lib/sync/hooks'));
  });

  it('is answered by the app itself', async () => {
    expect(await send({ type: 'check-now' })).toEqual({ ok: false, message: 'Ingen skole valgt' });
    expect(await send({ type: 'chat:key' })).toMatchObject({ ok: false, kind: 'reconnect' });
    expect(await storage.extApi.runtime.sendMessage({ type: 'chat:token' })).toMatchObject({ ok: false, kind: 'reconnect' });
  });

  it('says so about what the phone app does not have', async () => {
    for (const type of ['calendar:connect', 'calendar:sync-now', 'mcp:start']) {
      const answer = await send({ type });
      expect(answer.ok).toBe(false);
      expect(answer.message).toMatch(/findes kun i Lectiomizer til browseren/);
    }
  });

  it('opens Lectio\'s login for the onboarding\'s open-login', async () => {
    await send({ type: 'open-login', url: `${school}login.aspx` });
    expect(native.opened[0]).toMatchObject({ url: `${school}login.aspx`, title: 'Log ind på Lectio' });
  });

  it('saves the student\'s own API key once they have allowed the provider', async () => {
    const account = await import('@/lib/agent/account');
    native.http = async (options) => ({ status: 200, url: options.url, headers: { 'content-type': 'application/json' }, data: { data: [{ id: 'model-a' }] } });
    expect(await send({ type: 'chat:key-save', baseUrl: 'https://openrouter.ai/api/v1', key: 'sk-test-1234' })).toMatchObject({ ok: false });
    await account.requestKeyPermissions('https://openrouter.ai/*');
    expect(await send({ type: 'chat:key-save', baseUrl: 'https://openrouter.ai/api/v1', key: 'sk-test-1234' })).toEqual({ ok: true });
    expect(await send({ type: 'chat:key' })).toMatchObject({ ok: true, key: 'sk-test-1234' });
    expect((await account.loadAccount()).keyModels).toEqual([{ slug: 'model-a', name: 'model-a' }]);
    expect(native.requests.at(-1).headers.authorization).toBe('Bearer sk-test-1234');
  });

  it('signs in with ChatGPT in the in-app browser, ending at the loopback callback', async () => {
    const account = await import('@/lib/agent/account');
    expect(await send({ type: 'chat:connect' })).toMatchObject({ ok: false });
    await account.requestChatPermissions();
    let close!: () => void;
    native.browser = (options) => new Promise((resolve) => (close = () => resolve({ finished: false, url: options.url })));
    expect(await send({ type: 'chat:connect' })).toEqual({ ok: true, started: true });
    expect((await account.loadAccount()).pending).toBe(true);
    const [opened] = native.opened;
    const redirect = new URL(opened.url).searchParams.get('redirect_uri')!;
    expect(opened.url).toContain('https://auth.openai.com/');
    expect(opened).not.toHaveProperty('cookieDomains');
    expect(new RegExp(opened.finishPattern, 'i').test(`${redirect}?code=abc&state=xyz`)).toBe(true);
    expect(new RegExp(opened.finishPattern, 'i').test(opened.url)).toBe(false);
    // The student closes the page without signing in.
    close();
    await tick(50);
    expect((await account.loadAccount()).pending).toBe(false);
  });
});

describe('notifications', () => {
  it('asks for permission the first time there is something to show, then shows it', async () => {
    const { showNotices } = await import('@/mobile/notifications');
    expect(native.asked).toBe(0);
    await showNotices([]);
    expect(native.asked).toBe(0);
    await showNotices([{ id: 'n1', kind: 'message', createdAt: 0, read: false, item: { id: 'm1', title: 'Ekskursion fredag', href: `${school}beskeder2.aspx?type=visbesked&id=1`, description: 'Lene Madsen' } }]);
    expect(native.asked).toBe(1);
    expect(native.scheduled).toHaveLength(1);
    expect(native.scheduled[0]).toMatchObject({ extra: { notice: 'n1' } });
    expect(native.scheduled[0].title).toBeTruthy();
  });

  it('opens the bell when a summary is tapped', async () => {
    await native.listeners.localNotificationActionPerformed({ notification: { extra: { notice: 'summary' } } });
    expect(window.location.hash).toBe('#/?notifications=1');
  });
});
