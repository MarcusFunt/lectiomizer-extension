import { isFixtureMode, isLoginPage, lectioFetch, ORIGIN, serializeForm } from '@/lib/lectio/client';
import { readAssignment } from '@/lib/lectio/readers/assignment.js';
import type { AssignmentData } from './model';

const read = readAssignment as (doc: Document) => AssignmentData;
const origins = new Set([ORIGIN, 'https://lectio.dk']);

function unique(url: URL, name: string) {
  const values = url.searchParams.getAll(name);
  return values.length === 1 && /^\d+$/.test(values[0]) ? values[0] : null;
}

function assignmentAddress(url: URL) {
  const school = /^\/lectio\/(\d+)\/elevaflevering\.aspx$/i.exec(url.pathname)?.[1];
  if (!school || !origins.has(url.origin) || url.username || url.password) return null;
  const student = unique(url, 'elevid');
  const exercise = unique(url, 'exerciseid');
  return student && exercise ? { school, student, exercise } : null;
}

function parsePage(html: string, href: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll('script,base,link,style,img,iframe,object,embed,svg,video,audio,source,meta[http-equiv]').forEach((el) => el.remove());
  const doc = document.implementation.createHTMLDocument();
  const base = doc.createElement('base');
  base.href = href;
  doc.head.append(base);
  doc.body.append(doc.importNode(template.content, true));
  Object.defineProperty(doc, 'URL', { value: href });
  return doc;
}

function assertStudent(doc: Document, schoolPrefix: string, student: string) {
  const markers = doc.querySelectorAll('meta[name="msapplication-starturl"]');
  const content = markers[0]?.getAttribute('content');
  if (markers.length !== 1 || !content) throw new Error('Elevkontoen kunne ikke bekræftes.');
  const url = new URL(content, doc.URL);
  const type = url.searchParams.get('type')?.toLowerCase();
  if (url.origin !== new URL(doc.URL).origin || url.username || url.password ||
      !url.pathname.startsWith(schoolPrefix) || (type && type !== 'elev') || unique(url, 'elevid') !== student) {
    throw new Error('Elevkontoen er ændret eller kunne ikke bekræftes.');
  }
}

export type SubmissionResult =
  | { status: 'confirmed'; receipt: { href: string; label: string; timeText: string } }
  | { status: 'unknown' };

export const submissionProblem = 'Lectio har ikke bekræftet afleveringen. Åbn opgaven i Lectio, og tjek, om filen står under indlæg, før du prøver igen.';
const uncertain = new Set<string>();
const active = new Set<string>();

function attemptKey(href: string) {
  const identity = assignmentAddress(new URL(href));
  return identity ? [identity.school, identity.student, identity.exercise].join(':') : null;
}

export function submissionNeedsReview(href: string) {
  const key = attemptKey(href);
  return !!key && uncertain.has(key);
}

/** Stop waiting without tearing down the transport's cookie-renewal lock. */
async function untilAborted<T>(task: Promise<T>, signal: AbortSignal): Promise<T> {
  let onAbort: () => void = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([task, cancelled]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

export async function submitAssignmentFile({ href, expectedStudent, file, comment, signal, fetcher }:{
  href: string; expectedStudent: string; file: File; comment: string; signal: AbortSignal; fetcher?: typeof fetch;
}): Promise<SubmissionResult> {
  const url = new URL(href);
  const identity = assignmentAddress(url);
  const key = attemptKey(href);
  if (!identity || !key || identity.student !== expectedStudent) throw new Error('Opgaven stemmer ikke med den bekræftede elevkonto.');
  if (!file.size) throw new Error('Filen er tom. Vælg den rigtige fil, og prøv igen.');
  if (!fetcher && isFixtureMode()) throw new Error('Demotilstand sender ikke afleveringer.');
  if (uncertain.has(key)) return { status: 'unknown' };
  if (active.has(key)) throw new Error('Der er allerede en aflevering i gang.');
  active.add(key);
  try {
    const locks = navigator.locks;
    if (locks) return await locks.request('lectiomizer:hand-in:' + key, { ifAvailable: true }, (lock) => {
      if (!lock) throw new Error('Der er allerede en aflevering i gang i en anden fane.');
      return submit();
    });
    return await submit();
  } finally {
    active.delete(key);
  }

  async function submit(): Promise<SubmissionResult> {
    const { school, student, exercise } = identity!;
    const prefix = '/lectio/' + school + '/';
    const schoolUrl = new URL(prefix, url);
    const home = new URL('forside.aspx', schoolUrl);
    const upload = new URL('dokumentupload.aspx', schoolUrl);
    const assignment = new URL('ElevAflevering.aspx', schoolUrl);
    assignment.search = new URLSearchParams({ elevid: student, exerciseid: exercise,
      ...(url.searchParams.has('prevurl') ? { prevurl: 'OpgaverElev.aspx' } : {}) }).toString();

    const send = async (target: URL, init: RequestInit = {}, ms = 12_000) => {
      const current = AbortSignal.any([signal, AbortSignal.timeout(ms)]);
      current.throwIfAborted();
      const f = fetcher ?? ((u: string | URL | Request, opts?: RequestInit) => lectioFetch(String(u), opts));
      const response = await untilAborted(f(target.href, { cache: 'no-store', credentials: 'include', redirect: 'manual',
        referrerPolicy: 'no-referrer', headers: { 'cache-control': 'no-cache, no-store', pragma: 'no-cache' }, ...init, signal: current }), current);
      current.throwIfAborted();
      return { response, current };
    };

    const sameAssignment = (target: URL) => {
      const result = assignmentAddress(target);
      return result?.school === school && result.student === student && result.exercise === exercise && target.origin === assignment.origin;
    };

    async function readLive(target: URL) {
      const { response, current } = await send(target, { method: 'GET' });
      if (!response.ok || !response.url || response.redirected) throw new Error('Den aktuelle Lectio-side kunne ikke hentes.');
      const returned = new URL(response.url);
      if (target === assignment ? !sameAssignment(returned) : returned.origin !== target.origin || returned.pathname.toLowerCase() !== target.pathname.toLowerCase()) {
        throw new Error('Lectio svarede med en anden side end forventet.');
      }
      const doc = parsePage(await response.text(), returned.href);
      current.throwIfAborted();
      if (isLoginPage(returned.href, doc)) throw new Error('Log ind på Lectio, før du afleverer.');
      assertStudent(doc, prefix, student);
      return doc;
    }

    async function preflight() {
      await readLive(home);
      const doc = await readLive(assignment);
      const data = read(doc);
      const chooser = data.handIn?.chooser;
      const form = doc.querySelector<HTMLFormElement>('form#aspnetForm');
      if (data.group || !chooser || !form ||
          !Array.from(form.elements).some((el) => el.getAttribute('name') === chooser.field) ||
          !sameAssignment(new URL(form.getAttribute('action') || doc.URL, doc.URL))) {
        throw new Error('Lectiomizer kunne ikke bekræfte en åben individuel aflevering. Brug den officielle Lectio-side.');
      }
      return { data, chooser, form };
    }

    const receiptFor = (data: AssignmentData, id: string) => {
      for (const entry of data.entries) for (const doc of entry.documents) {
        try {
          const link = new URL(doc.href);
          if (link.origin !== assignment.origin || link.username || link.password ||
              link.pathname.toLowerCase() !== prefix + 'dokumenthent.aspx') continue;
          const values = link.searchParams.getAll('documentid');
          if (values.length === 1 && /^(?:DT)?\d+$/.test(values[0]) && values[0].replace(/^DT/, '') === id) {
            return { href: link.href, label: doc.label, timeText: entry.timeText };
          }
        } catch { /* malformed links are not receipts */ }
      }
      return undefined;
    };

    await preflight();
    const body = new FormData();
    body.append('file', file, file.name);
    const { response, current } = await send(upload, { method: 'POST', body }, 60_000);
    if (response.status === 413) throw new Error('Filen er for stor til Lectio.');
    if (!response.ok || response.url !== upload.href || response.redirected) throw new Error('Filen blev ikke klargjort til aflevering.');
    const answer: { serializedId?: unknown } | null = await response.json();
    current.throwIfAborted();
    const serializedId = answer?.serializedId;
    if (typeof serializedId !== 'string' || !/^DT\d{1,20}$/.test(serializedId)) throw new Error('Lectio bekræftede ikke uploaden.');
    const { data, chooser, form } = await preflight();
    const documentId = serializedId.slice(2);
    if (receiptFor(data, documentId)) throw new Error('Dokumentet findes allerede blandt Lectios indlæg. Kontrollér det i Lectio.');

    const fields = new URLSearchParams(serializeForm(form));
    fields.set('__EVENTTARGET', chooser.target);
    fields.set('__EVENTARGUMENT', chooser.argument);
    fields.set(chooser.field, JSON.stringify({ serializedId }));
    const name = data.handIn?.comment?.getAttribute('name');
    if (name) fields.set(name, comment);
    else if (comment.trim()) throw new Error('Kommentaren kan ikke afleveres fra denne side. Brug den officielle Lectio-side.');

    signal.throwIfAborted();
    uncertain.add(key!);
    try {
      await send(assignment, { method: 'POST', body: fields });
    } catch { /* A lost response says nothing about whether Lectio committed the submission. */ }
    try {
      const receipt = receiptFor(read(await readLive(assignment)), documentId);
      if (receipt) {
        uncertain.delete(key!);
        return { status: 'confirmed', receipt };
      }
    } catch { /* No independent evidence means unknown, never success. */ }
    return { status: 'unknown' };
  }
}
