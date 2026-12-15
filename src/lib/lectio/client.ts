// The only place that talks to Lectio. Pages are fetched with the user's own
// Lectio session (cookies), parsed into a Document, and handed to the readers.
// Actions are ASP.NET postbacks: we re-submit Lectio's own form with the
// event target a button or link would have used.
import { isMobile } from '../platform';
import { createPageLocks } from './page-lock';

export const ORIGIN = 'https://www.lectio.dk';
const LECTIO_ORIGINS = new Set([ORIGIN, 'https://lectio.dk']);

function assertLectioDestination(value: string) {
  const url = new URL(value);
  if (!LECTIO_ORIGINS.has(url.origin) || url.username || url.password) {
    throw new Error('Anmodningen blev blokeret: adressen tilhører ikke Lectio.');
  }
}

export class NotLoggedInError extends Error {
  constructor() {
    super('Du er ikke logget ind på Lectio');
    this.name = 'NotLoggedInError';
  }
}

export class LectioHttpError extends Error {
  constructor(public status: number) {
    super(`Lectio svarede ${status}`);
    this.name = 'LectioHttpError';
  }
}

export interface RawResponse {
  url: string;
  status: number;
  html: string;
}

type Body = URLSearchParams | FormData;

export interface Transport {
  request(url: string, init?: { method?: 'GET' | 'POST'; body?: Body }): Promise<RawResponse>;
}

// ---------------------------------------------------------------- the session gate
// Lectio's ASP.NET session ends after an hour without requests. The next request
// then signs in again with the "stay logged in" cookie (autologinkeyV2), and
// Lectio answers with a new key. If several requests arrive at once with the old
// key, Lectio treats it as a stolen key: it clears the cookie and the student is
// logged out of Lectio everywhere. So when the session may have ended, one request
// goes alone and the rest wait for it; while it is known to be alive, requests run
// side by side. The lock (Web Locks) is shared by every extension page, so the app
// tab, the toolbar popup and the background check (offscreen document) take turns.
//
// The phone app is one page with its own cookie store. What a previous run of the app
// saw says nothing there: the session cookie may be gone with the old process (Android
// drops session cookies when the app starts), and the app may have been closed for
// hours. So there the lock lives in the page (page-lock.ts) and "alive" is only what
// this run has seen: after a start the first request always goes alone.

const SESSION_LOCK = 'lectiomizer:lectio-session';
const SESSION_AT_KEY = 'lectiomizer:lectioSessionAt';
/** Well inside Lectio's hour, so a session we call alive still is. */
const SESSION_ALIVE_MS = 15 * 60_000;

/** Web Locks in the extension; the phone app's own lock (see above). Undefined where there are neither (tests). */
const pageLocks = isMobile ? createPageLocks() : null;
const sessionLocks = (): LockManager | undefined => (pageLocks as unknown as LockManager | null) ?? (globalThis as any).navigator?.locks;

let sessionAtHere = 0;
function sessionAt(): number {
  if (isMobile) return sessionAtHere;
  try {
    return Math.max(sessionAtHere, Number(localStorage.getItem(SESSION_AT_KEY)) || 0);
  } catch {
    return sessionAtHere;
  }
}
function markSessionAlive() {
  sessionAtHere = Date.now();
  if (isMobile) return;
  try {
    localStorage.setItem(SESSION_AT_KEY, String(sessionAtHere));
  } catch {
    /* no localStorage here: this page alone remembers it */
  }
}
/** Lectio answered as a signed-in student: a normal response that didn't end on a login page. */
function signedIn(response: Response): boolean {
  if (response.type === 'opaqueredirect' || response.status >= 300) return false;
  try {
    const landed = new URL(response.url);
    return /(^|\.)lectio\.dk$/i.test(landed.hostname) && !/\/login\w*\.aspx$/i.test(landed.pathname);
  } catch {
    return false;
  }
}

/** At most one request to Lectio starts per this many ms from a page, so a burst is spread out. */
const MIN_GAP_MS = 60;
let nextStart = 0;
async function waitTurn() {
  const now = Date.now();
  const at = Math.max(now, nextStart);
  nextStart = at + MIN_GAP_MS;
  if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
}

// How a request reaches lectio.dk. The extension's host permission lets fetch do it
// with the student's cookies. A web view can't fetch Lectio cross-origin, so the phone
// app swaps in native HTTP with the native cookie store (src/mobile/http.ts), which
// answers like fetch: the final URL after redirects, the status, the body.
let lectioHttp: typeof fetch | null = null;
export const setLectioHttp = (f: typeof fetch) => {
  lectioHttp = f;
};

/**
 * fetch() for anything on lectio.dk sent with the student's cookies. Use it
 * instead of fetch, so no request can start a sign-in race (see above).
 */
export async function lectioFetch(url: string, init: RequestInit = {}): Promise<Response> {
  assertLectioDestination(url);
  const send = async () => {
    init.signal?.throwIfAborted();
    await waitTurn();
    init.signal?.throwIfAborted();
    return (lectioHttp ?? fetch)(url, { credentials: 'include', ...init });
  };
  const locks = sessionLocks();
  if (!locks) return send();
  const alive = () => Date.now() - sessionAt() < SESSION_ALIVE_MS;
  const sendAndNote = async () => {
    const response = await send();
    if (signedIn(response)) markSessionAlive();
    return response;
  };
  for (;;) {
    if (!alive()) {
      // The request ahead of us may have renewed the session while we waited: then join the others.
      const alone = await locks.request(SESSION_LOCK, { mode: 'exclusive' }, async () => (alive() ? null : { response: await sendAndNote() }));
      if (alone) return alone.response;
    }
    // In the phone app the in-app browser may have had the session to itself while this
    // request waited its turn (lectioAlone): then it is unknown again, and we start over.
    const together = await locks.request(SESSION_LOCK, { mode: 'shared' }, async () => (isMobile && !alive() ? null : { response: await sendAndNote() }));
    if (together) return together.response;
  }
}

/**
 * Run something that uses the student's Lectio cookies outside lectioFetch – the phone
 * app's in-app browser on a Lectio page, where the student may log in, log out or let
 * Lectio renew the session – while every request from the app waits. Afterwards the
 * session is unknown again, so the next request goes alone.
 */
export async function lectioAlone<T>(run: () => Promise<T>): Promise<T> {
  const locks = sessionLocks();
  const forget = () => {
    sessionAtHere = 0;
    if (isMobile) return;
    try {
      localStorage.removeItem(SESSION_AT_KEY);
    } catch {
      /* no localStorage here */
    }
  };
  // Forgotten from the moment we have the lock, so a request made meanwhile queues up to go alone.
  const alone = async () => {
    forget();
    return run();
  };
  try {
    return locks ? await locks.request(SESSION_LOCK, { mode: 'exclusive' }, alone) : await alone();
  } finally {
    forget();
  }
}

/** Inside the extension (and the phone app, see setLectioHttp): Lectio fetched with the student's cookies. */
export const extensionTransport: Transport = {
  async request(url, init = {}) {
    let response: Response;
    try {
      response = await lectioFetch(url, {
        method: init.method ?? 'GET',
        body: init.body,
        credentials: 'include',
        redirect: 'follow',
      });
    } catch (error) {
      if (await loggedOut(url)) throw new NotLoggedInError();
      throw error;
    }
    return { url: response.url || url, status: response.status, html: await response.text() };
  },
};

/**
 * Schools with UniLogin (or another outside login) send a logged-out request
 * from login.aspx straight on to that site. We have no host permission there
 * and it sends no CORS headers, so fetch just fails with a network error
 * instead of landing on a login page. Ask the school's forside without
 * following redirects: signed in it answers 200, signed out it redirects.
 * (The phone app's native HTTP could follow the redirect; it fails the same
 * way on purpose, so this stays the one place that tells the two apart.)
 */
async function loggedOut(url: string): Promise<boolean> {
  const school = url.match(/^https:\/\/(?:www\.)?lectio\.dk\/lectio\/\d+\//i)?.[0];
  if (!school) return false;
  try {
    const probe = await lectioFetch(`${school}forside.aspx`, { redirect: 'manual' });
    return probe.type === 'opaqueredirect' || (probe.status >= 300 && probe.status < 400);
  } catch {
    return false;
  }
}

/** `npm run dev:app`: pages come from captured fixtures served by the dev server. */
export const fixtureTransport: Transport = {
  async request(url, init = {}) {
    const response = await fetch(`/__lectio?url=${encodeURIComponent(url)}`, {
      method: init.method ?? 'GET',
      body: init.body,
    });
    return { url: response.headers.get('x-lectio-url') || url, status: response.status, html: await response.text() };
  },
};

const inExtension = !!(globalThis as any).chrome?.runtime?.id;
let transport: Transport = inExtension ? extensionTransport : fixtureTransport;
export const setTransport = (t: Transport) => {
  transport = t;
};
export const isFixtureMode = () => transport === fixtureTransport;

// Inline script text of parsed pages, kept off the DOM: Lectio sometimes answers a
// postback with a script that asks the next step (e.g. confirm() then post again).
const scriptTexts = new WeakMap<Document, string[]>();

/** The inline <script> sources a parsed Lectio page carried (never run). */
export const inlineScripts = (doc: Document): string[] => scriptTexts.get(doc) ?? [];

/** Parse HTML so links resolve and `doc.URL` is the real Lectio address (readers rely on both). */
export function parseDocument(html: string, url: string): Document {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const base = doc.createElement('base');
  base.href = url;
  doc.head.prepend(base);
  Object.defineProperty(doc, 'URL', { value: url, configurable: true });
  try {
    Object.defineProperty(doc, 'location', { value: new URL(url), configurable: true });
  } catch {
    /* jsdom: location is not redefinable; readers fall back to doc.URL */
  }
  scriptTexts.set(doc, Array.from(doc.querySelectorAll('script:not([src])'), (el) => el.textContent || ''));
  // Never let Lectio's markup load scripts or trackers into our page.
  doc.querySelectorAll('script, link[rel="stylesheet"], style').forEach((el) => el.remove());
  return doc;
}

export function isLoginPage(url: string, doc: Document): boolean {
  const path = new URL(url).pathname.toLowerCase();
  if (/\/login(_list|_qr|\w*)?\.aspx$/.test(path) || /nemlog-in|mitid|unilogin/.test(url)) return true;
  // Authenticated pages always offer "Log ud" in the master menu.
  const hasLogout = Array.from(doc.querySelectorAll('a[href]')).some((a) => /logout\.aspx/i.test(a.getAttribute('href') || ''));
  const hasLoginForm = !!doc.querySelector('input[type="password"], [id$="username"]');
  return !hasLogout && hasLoginForm;
}

/** Called with every Lectio page we load (e.g. to notice the school year changing). */
const pageListeners = new Set<(doc: Document) => void>();
export function onPageLoaded(listener: (doc: Document) => void): () => void {
  pageListeners.add(listener);
  return () => pageListeners.delete(listener);
}

async function load(url: string, init?: { method?: 'GET' | 'POST'; body?: Body }): Promise<Document> {
  const res = await transport.request(url, init);
  if (res.status >= 400) throw new LectioHttpError(res.status);
  const doc = parseDocument(res.html, res.url);
  if (isLoginPage(res.url, doc)) throw new NotLoggedInError();
  for (const listener of pageListeners) {
    try {
      listener(doc);
    } catch {
      /* a listener must never break loading a page */
    }
  }
  return doc;
}

/**
 * A file Lectio serves (dokumenthent.aspx): the raw bytes with the user's
 * session. Lectio sends everything as application/octet-stream, so callers set
 * the real type themselves.
 */
export async function fetchFile(url: string, signal?: AbortSignal): Promise<Blob> {
  const response = isFixtureMode()
    ? await fetch(`/__lectio?url=${encodeURIComponent(url)}`, { signal })
    : await lectioFetch(url, { redirect: 'follow', signal });
  if (response.status >= 400) throw new LectioHttpError(response.status);
  // A logged-out request lands on Lectio's (HTML) login page instead of the file.
  if (/\/login\w*\.aspx$/i.test(new URL(response.url || url).pathname)) throw new NotLoggedInError();
  return response.blob();
}

export function absolute(pathOrUrl: string, base: string): string {
  return new URL(pathOrUrl, base).href;
}

export function getPage(url: string): Promise<Document> {
  return load(url);
}

/** A Lectio response that isn't a page (e.g. the JSON behind its search boxes). */
export async function getText(url: string): Promise<string> {
  const res = await transport.request(url);
  if (res.status >= 400) throw new LectioHttpError(res.status);
  if (/\/login\w*\.aspx$/i.test(new URL(res.url).pathname)) throw new NotLoggedInError();
  return res.html;
}

// ---------------------------------------------------------------- postbacks

export interface PostbackTarget {
  target: string;
  argument: string;
}

const DO_POSTBACK = /__doPostBack\(\s*\\?['"]([^'"\\]*)\\?['"]\s*,\s*\\?['"]([^'"\\]*)\\?['"]\s*\)/;
const WEBFORM = /WebForm_PostBackOptions\(\s*["']([^"']*)["']\s*,\s*["']([^"']*)["']/;

/** Event target of a Lectio link/button, from its href, onclick or name. */
export function postbackTarget(el: Element | null | undefined): PostbackTarget | null {
  if (!el) return null;
  const sources = [el.getAttribute('href'), el.getAttribute('onclick'), el.getAttribute('onchange')].filter(Boolean) as string[];
  for (const source of sources) {
    const decoded = source.replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    const m = decoded.match(DO_POSTBACK) || decoded.match(WEBFORM);
    if (m) return { target: m[1], argument: m[2] };
  }
  const name = el.getAttribute('name');
  if (name && /^(submit|button|image)$/i.test(el.getAttribute('type') || '')) return { target: '', argument: '' };
  return null;
}

/** Serialize a form the way the browser would on submit. */
export function serializeForm(form: HTMLFormElement, submitter?: Element | null): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const el of Array.from(form.elements) as Array<HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement>) {
    const name = el.getAttribute('name');
    if (!name || el.hasAttribute('disabled')) continue;
    const tag = el.tagName;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (tag === 'INPUT') {
      if (type === 'file') continue;
      if (['submit', 'button', 'image', 'reset'].includes(type)) {
        if (el === submitter) out.push([name, el.getAttribute('value') ?? '']);
        continue;
      }
      if ((type === 'checkbox' || type === 'radio') && !el.hasAttribute('checked') && !el.checked) continue;
      out.push([name, el.value ?? el.getAttribute('value') ?? (type === 'checkbox' ? 'on' : '')]);
    } else if (tag === 'SELECT') {
      const selected = Array.from(el.querySelectorAll('option')).filter((o) => o.hasAttribute('selected') || (o as HTMLOptionElement).selected);
      const chosen = selected.length ? selected : el.hasAttribute('multiple') ? [] : [el.querySelector('option')].filter(Boolean);
      for (const option of chosen as HTMLOptionElement[]) out.push([name, option.getAttribute('value') ?? option.textContent ?? '']);
    } else if (tag === 'TEXTAREA') {
      out.push([name, el.value ?? el.textContent ?? '']);
    } else if (tag === 'BUTTON' && el === submitter) {
      out.push([name, el.getAttribute('value') ?? '']);
    }
  }
  return out;
}

export interface PostbackOptions {
  /** Event target (e.g. from postbackTarget()). Omit when using `submitter`. */
  target?: string;
  argument?: string;
  /** A submit button in the doc, sent as if clicked. */
  submitter?: Element | null;
  /** Field values to override/add, by input name (or an element from the doc). */
  fields?: Record<string, string> | Array<[string | Element, string]>;
  /** Field names to leave out (e.g. checkboxes that are checked in the loaded page but unticked now). */
  omit?: string[];
  files?: Array<[string, File]>;
}

/** Re-submit Lectio's form from a previously loaded page and return the resulting page. */
export async function postback(doc: Document, options: PostbackOptions): Promise<Document> {
  const form = (doc.querySelector('form#aspnetForm') || doc.forms[0]) as HTMLFormElement | null;
  if (!form) throw new Error('Lectio-siden har ingen formular');
  const entries = new Map<string, string[]>();
  for (const [k, v] of serializeForm(form, options.submitter)) entries.set(k, [...(entries.get(k) || []), v]);
  const set = (k: string, v: string) => entries.set(k, [v]);
  for (const name of options.omit || []) entries.delete(name);
  set('__EVENTTARGET', options.target ?? '');
  set('__EVENTARGUMENT', options.argument ?? '');
  const fields = Array.isArray(options.fields) ? options.fields : Object.entries(options.fields || {});
  for (const [key, value] of fields) {
    const name = typeof key === 'string' ? key : key.getAttribute('name');
    if (name) set(name, value);
  }
  const action = new URL(form.getAttribute('action') || doc.URL, doc.URL).href;
  assertLectioDestination(action);
  const schoolOf = (value: string) => new URL(value).pathname.match(/^\/lectio\/(\d+)\//i)?.[1];
  if (!schoolOf(doc.URL) || schoolOf(doc.URL) !== schoolOf(action)) throw new Error('Formularen tilhører ikke denne skole.');
  let body: Body;
  if (options.files?.length) {
    body = new FormData();
    for (const [k, values] of entries) for (const v of values) body.append(k, v);
    for (const [k, file] of options.files) body.append(k, file);
  } else {
    body = new URLSearchParams();
    for (const [k, values] of entries) for (const v of values) body.append(k, v);
  }
  return load(action, { method: 'POST', body });
}

// ---------------------------------------------------------------- editor files

export interface UploadedEditorFile {
  /** Path as Lectio stores it in documents, e.g. "/lectio/681/lc/ext/DT123/billede.png". */
  url: string;
  fileName: string;
}

/**
 * Upload a file the way Lectio's document editor (CKEditor) does when you paste
 * or drop an image: POST to editorapi's posteditorfile, which answers with
 * CKEditor's JSON ({ uploaded, fileName, url } or { error: { message } }).
 * The returned URL is then referenced from the document HTML.
 */
export async function uploadEditorFile(schoolId: string, file: File): Promise<UploadedEditorFile> {
  if (isFixtureMode()) return { url: URL.createObjectURL(file), fileName: file.name };
  const body = new FormData();
  body.append('upload', file, file.name);
  const res = await transport.request(`${ORIGIN}/lectio/${schoolId}/lcutil/editorapi.api/posteditorfile`, { method: 'POST', body });
  if (/login|nemlog-in|unilogin/i.test(new URL(res.url).pathname + new URL(res.url).hostname)) throw new NotLoggedInError();
  if (res.status >= 400) throw new LectioHttpError(res.status);
  let json: { uploaded?: number; url?: string; fileName?: string; error?: { message?: string } };
  try {
    json = JSON.parse(res.html);
  } catch {
    throw new Error('Lectio svarede ikke som forventet på uploaden');
  }
  if (!json.url || json.uploaded === 0) throw new Error(json.error?.message || `Kunne ikke uploade ${file.name}`);
  return { url: json.url, fileName: json.fileName || file.name };
}

// ---------------------------------------------------------------- documents

/**
 * Upload a file the way Lectio's document chooser ("Vælg dokument", hand-ins,
 * message attachments) does: POST it as `file` to the school's dokumentupload.aspx,
 * which answers `{"serializedId":"DT…"}`. The id is then handed to the page by
 * writing `JSON.stringify({ serializedId })` into the chooser's hidden
 * `…$selectedDocumentId` field and posting back (see readDocumentChooser).
 */
export async function uploadDocument(pageUrl: string, file: File): Promise<string> {
  if (isFixtureMode()) return 'DT0';
  const school = pageUrl.match(/^(https?:\/\/[^/]+\/lectio\/\d+)\//i)?.[1];
  if (!school) throw new Error('Kunne ikke finde skolen i Lectio-adressen');
  const body = new FormData();
  body.append('file', file, file.name);
  const res = await transport.request(`${school}/dokumentupload.aspx`, { method: 'POST', body });
  const landed = new URL(res.url);
  if (/login|nemlog-in|unilogin|mitid/i.test(landed.pathname + landed.hostname)) throw new NotLoggedInError();
  if (res.status === 413) throw new Error(`${file.name} er for stor til Lectio`);
  if (res.status >= 400) throw new LectioHttpError(res.status);
  let json: { serializedId?: string };
  try {
    json = JSON.parse(res.html);
  } catch {
    throw new Error(`Lectio tog ikke imod ${file.name}`);
  }
  if (!json.serializedId) throw new Error(`Lectio tog ikke imod ${file.name}`);
  return json.serializedId;
}

/** Click a Lectio link/button found in `doc`: follows normal links, posts back otherwise. */
export async function activate(doc: Document, el: Element | null | undefined, extra?: Omit<PostbackOptions, 'target' | 'argument'>): Promise<Document> {
  if (!el) throw new Error('Handlingen findes ikke længere på Lectio-siden');
  const target = postbackTarget(el);
  if (target && (target.target || !el.matches('a'))) {
    return postback(doc, { ...extra, ...target, submitter: target.target ? undefined : el });
  }
  const href = el.getAttribute('href');
  if (href && !href.startsWith('javascript:') && !href.startsWith('#')) return getPage(new URL(href, doc.URL).href);
  throw new Error('Handlingen kunne ikke udføres uden for Lectio');
}
