// Guest deliberately does not import the app, its storage, the session keepalive,
// or any background service. Only a verified split-incognito document calls it.
import { readAssignments } from './lectio/readers/assignments.js';
import { readHomework } from './lectio/readers/homework.js';
import { readSchedule } from './lectio/readers/schedule.js';

const origins = new Set(['https://www.lectio.dk', 'https://lectio.dk']);
const origin = 'https://www.lectio.dk';
const pages = { schedule: 'SkemaNy.aspx', homework: 'material_lektieoversigt.aspx', assignments: 'OpgaverElev.aspx' } as const;

export type GuestSection = keyof typeof pages;
export type GuestRow = { title: string; detail: string };
export type GuestContext = { split: boolean; incognitoProcess: boolean; incognitoTab: boolean };
export type GuestBrowser = {
  runtime: { getManifest: () => { incognito?: string }; getURL: (path: 'guest.html') => string };
  extension?: { isAllowedIncognitoAccess?: () => Promise<boolean> };
  windows?: { create: (info: { incognito: true; url: string; focused: true }) => Promise<{ incognito?: boolean } | null | undefined> };
};

export const canReadGuest = ({ split, incognitoProcess, incognitoTab }: GuestContext) => split && incognitoProcess && incognitoTab;
export const supportsGuest = (api?: GuestBrowser | null) => api?.runtime?.getManifest().incognito === 'split';

export async function launchGuest(api?: GuestBrowser | null): Promise<'opened' | 'permission' | 'unsupported' | 'failed'> {
  if (!supportsGuest(api) || !api?.extension?.isAllowedIncognitoAccess || !api.windows) return 'unsupported';
  try {
    if (!await api.extension.isAllowedIncognitoAccess()) return 'permission';
    const result = await api.windows.create({ incognito: true, url: api.runtime.getURL('guest.html'), focused: true });
    // Chromium can withhold the new Window object from a regular split-mode caller.
    // The guest entrypoint independently verifies the destination before loading data.
    return result?.incognito === false ? 'failed' : 'opened';
  } catch {
    return 'failed';
  }
}

export function validGuestSchool(id: string) { return /^[0-9]{1,6}$/.test(id); }
const schoolPath = (school: string, page: string) => {
  if (!validGuestSchool(school)) throw new Error('Vælg en gyldig skole.');
  return new URL('/lectio/' + school + '/' + page, origin);
};
export const guestLoginUrl = (school: string) => schoolPath(school, 'login.aspx').href;
export const guestOriginalUrl = (school: string) => schoolPath(school, 'forside.aspx?lectiomizer=fra').href;

// Parse into an inert template; nothing from Lectio gets added to the live UI.
function parseInert(body: string, url: string): Document {
  const template = document.createElement('template');
  template.innerHTML = body;
  // Drop active/remote resources while the fragment is still in the inert template.
  template.content.querySelectorAll('script, style, link, base, img, iframe, object, embed, audio, video, picture, source, track, svg, math, portal, fencedframe, meta[http-equiv]').forEach((el) => el.remove());
  for (const el of template.content.querySelectorAll('[src],[srcset],[style]')) {
    for (const attribute of ['src', 'srcset', 'style']) el.removeAttribute(attribute);
  }
  const parsed = document.implementation.createHTMLDocument();
  parsed.body.append(parsed.importNode(template.content, true));
  Object.defineProperty(parsed, 'URL', { value: url });
  return parsed;
}

async function readHtml(url: URL, signal: AbortSignal, fetcher: typeof fetch, credentials: 'include' | 'omit') {
  const response = await fetcher(url.href, { method: 'GET', cache: 'no-store', credentials, redirect: 'manual', referrerPolicy: 'no-referrer', signal });
  signal.throwIfAborted();
  if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403 || (response.status >= 300 && response.status < 400)) {
    throw new Error('Log ind på Lectio i det samme inkognitovindue, og prøv igen.');
  }
  if (!response.ok || !response.url) throw new Error('Lectio kunne ikke læses.');
  const result = new URL(response.url);
  if (!origins.has(result.origin) || result.pathname.toLowerCase() !== url.pathname.toLowerCase()) {
    throw new Error('Lectio returnerede ikke den forventede side.');
  }
  const max = 4_000_000;
  if (Number(response.headers.get('content-length')) > max) throw new Error('Lectio-siden var for stor.');
  const body = await response.text();
  signal.throwIfAborted();
  if (body.length > max) throw new Error('Lectio-siden var for stor.');
  return parseInert(body, url.href);
}

function student(doc: Document): string | undefined {
  const value = doc.querySelector('meta[name="msapplication-starturl"]')?.getAttribute('content');
  if (!value) return undefined;
  try {
    const link = new URL(value, doc.URL);
    const school = /^\/lectio\/\d+\//.exec(new URL(doc.URL).pathname)?.[0];
    if (!origins.has(link.origin) || !school || !link.pathname.startsWith(school)) return undefined;
    const type = link.searchParams.get('type')?.toLowerCase();
    const id = link.searchParams.get('elevid');
    return (!type || type === 'elev') && id && /^\d+$/.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

export async function readGuestSchools(signal: AbortSignal, fetcher: typeof fetch = fetch) {
  const doc = await readHtml(new URL('/lectio/login_list.aspx?showall=1', origin), signal, fetcher, 'omit');
  const schools = new Map<string, string>();
  for (const link of doc.querySelectorAll('a[href]')) {
    try {
      const url = new URL(link.getAttribute('href') || '', origin);
      const id = /^\/lectio\/(\d{1,6})\//.exec(url.pathname)?.[1];
      const name = link.textContent?.replace(/\s+/g, ' ').trim();
      if (origins.has(url.origin) && id && name && !schools.has(id)) schools.set(id, name);
    } catch { /* skip malformed public links */ }
  }
  return [...schools].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'da'));
}

export async function readGuest(school: string, section: GuestSection, previousOwner: string | undefined, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<{ owner: string; rows: GuestRow[] }> {
  if (!Object.hasOwn(pages, section)) throw new Error('Ukendt visning.');
  const home = schoolPath(school, 'forside.aspx');
  const firstOwner = student(await readHtml(home, signal, fetcher, 'include'));
  if (!firstOwner) throw new Error('Elevkontoen kunne ikke bekræftes. Kontrollér login på Lectio.');
  if (previousOwner && firstOwner !== previousOwner) throw new Error('Elevkontoen er ændret. Afslut gæstevisningen, før du fortsætter.');
  const doc = await readHtml(schoolPath(school, pages[section]), signal, fetcher, 'include');
  const pageOwner = student(doc);
  if (pageOwner !== firstOwner) throw new Error('Elevkontoen kunne ikke bekræftes på siden. Ingen data vist.');
  const lastOwner = student(await readHtml(home, signal, fetcher, 'include'));
  if (lastOwner !== firstOwner) throw new Error('Elevkontoen kunne ikke bekræftes efter læsning. Ingen data vist.');
  signal.throwIfAborted();

  switch (section) {
    case 'assignments':
      return { owner: firstOwner, rows: readAssignments(doc).assignments.map((r) => ({ title: r.title, detail: [r.hold, r.deadlineText, r.status].filter(Boolean).join(' · ') })) };
    case 'schedule':
      return { owner: firstOwner, rows: readSchedule(doc).map((r) => ({ title: r.title, detail: [r.start, r.rooms.join(', '), r.status === 'normal' ? '' : r.status].filter(Boolean).join(' · ') })) };
    case 'homework':
      if (!doc.querySelector('table[id$="LektieOverblikGV"]')) throw new Error('Lektielisten kunne ikke bekræftes. Tjek den i Lectio.');
      return { owner: firstOwner, rows: readHomework(doc).rows.map((r) => ({ title: r.lesson.title, detail: [...r.items.map((item) => item.title), r.note].filter(Boolean).join(' · ') })) };
  }
}
