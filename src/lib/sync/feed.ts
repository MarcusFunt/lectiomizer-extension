// Calendar subscription link (Proton, Apple, Outlook and other calendars without an API).
// After each background check the schedule is built as an .ics file (the same one the
// Skema export makes) and uploaded to Lectiomizer's server (server/src/feeds.ts), where a
// calendar app fetches it from a secret link. Off by default; only sent once it's turned on.
//
// Two random secrets live in storage.local: `token`, which is the link (the server derives the
// row id and the encryption key from it and never stores it), and `write`, which only this
// browser knows and which is needed to change or delete the feed.
import { assertCurrentLease } from '../lectio/device-account';
import type { AccountLease } from '../lectio/account-model';
import { getItem, setItem } from '../storage';
import { http } from '../http';
import { VOTES_API } from '../votes-host';
import { hasCompleteWeek } from './week-coverage.js';
import { weeksFrom } from '../lectio/readers/schedule.js';
import { buildIcs, type IcsDeadline } from '@/features/schedule/ics';
import { loadPrefs, type FeedItem, type Lesson, type SyncPrefs } from './store';
import type { Week } from './read';

export const FEED_KEY = 'calendarFeed';
export const FEED_STATUS_KEY = 'calendarFeedStatus';
/** Same key as the teacher ratings: only a speed bump, it ships in the extension. */
const CLIENT_KEY: string = (import.meta.env.WXT_VOTES_KEY || '').trim();
/** Re-upload an unchanged feed this often, so the server (which deletes feeds after 30 days) keeps it. */
const REFRESH_MS = 24 * 3_600_000;

export interface FeedPrefs {
  enabled: boolean;
  revocationPending?: boolean;
  token: string;
  write: string;
}
export interface FeedStatus {
  state?: 'idle' | 'syncing' | 'ok' | 'error';
  message?: string;
  syncedAt?: number;
  lessons?: number;
  deadlines?: number;
  weeks?: number;
  /** Hash of the last uploaded calendar (without DTSTAMP), to skip unchanged uploads. */
  hash?: string;
}

export const loadFeed = () => getItem<FeedPrefs>(FEED_KEY, { enabled: false, token: '', write: '' });
export const loadFeedStatus = () => getItem<FeedStatus>(FEED_STATUS_KEY, {});
async function saveFeedStatus(patch: FeedStatus) {
  await setItem(FEED_STATUS_KEY, { ...(await loadFeedStatus()), ...patch });
}

/** 32 random bytes as base64url (43 characters). */
export function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const feedUrl = (token: string) => `${VOTES_API}/v1/feed/${token}.ics`;
/** webcal:// opens the subscribe dialog in Apple Calendar and Outlook. */
export const webcalUrl = (token: string) => feedUrl(token).replace(/^https:/, 'webcal:');

function hashOf(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36) + ':' + text.length;
}

/** Deadlines still to hand in, from the background check's assignment feed. */
export function feedDeadlines(items: FeedItem[], now: number): IcsDeadline[] {
  return items.flatMap((item) => {
    if (!item?.id || !item.deadline || item.delivered || (item as { notify?: boolean }).notify === false) return [];
    const deadline = new Date(item.deadline);
    if (Number.isNaN(deadline.getTime()) || deadline.getTime() <= now) return [];
    // The description is already "<hold> · Frist: <text>" (feeds.js), which is what the .ics shows.
    return [{ id: item.id, title: item.title, href: item.href, deadline, hold: item.description || undefined }];
  });
}

export type FeedBuild = { ics: string; hash: string; lessons: number; deadlines: number; weeks: number } | { problem: string };

/**
 * The calendar to upload, or why not to upload now. Every wanted week must have
 * been read: the feed replaces the whole calendar, so a week that failed would
 * otherwise vanish from the student's calendar until the next check.
 */
export function buildFeed(weeks: Week[], prefs: Pick<SyncPrefs, 'weeks' | 'cancelled' | 'deadlines'>, assignments: unknown, now: number): FeedBuild {
  const wanted: string[][] = weeksFrom(new Date(now), prefs.weeks).map((w: { dates: string[] }) => w.dates);
  const byStart = new Map(weeks.filter(w => Array.isArray(w?.dates) && w.dates.length > 0).map(w => [w.dates[0], w]));
  const read = wanted.map((dates) => byStart.get(dates[0]));
  const missing = read.filter((w, index) => !hasCompleteWeek(w, wanted[index])).length;
  if (missing) return { problem: `${missing} ${missing === 1 ? 'uge kunne' : 'uger kunne'} ikke læses, så kalenderen blev ikke opdateret. Prøver igen ved næste tjek.` };
  if (prefs.deadlines && !Array.isArray(assignments)) return { problem: 'Afleveringerne kunne ikke læses, så kalenderen blev ikke opdateret. Prøver igen ved næste tjek.' };
  const lessons: Lesson[] = read.flatMap((w) => w!.lessons || []).filter((l) => prefs.cancelled || l.status !== 'cancelled');
  const deadlines = prefs.deadlines ? feedDeadlines(assignments as FeedItem[], now) : [];
  const ics = buildIcs({ lessons, deadlines, now: new Date(now), name: 'Lectio' });
  return { ics, hash: hashOf(ics.replace(/^DTSTAMP:.*\r\n/gm, '')), lessons: lessons.length, deadlines: deadlines.length, weeks: wanted.length };
}

async function call(method: 'PUT' | 'DELETE', body: object, send: typeof fetch = http) {
  const response = await send(`${VOTES_API}/v1/feed`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Lectiomizer-Key': CLIENT_KEY },
    body: JSON.stringify(body),
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null))?.error;
    throw new Error(
      error === 'too_large' || response.status === 413
        ? 'Kalenderen er for stor. Vælg færre uger.'
        : error === 'rate_limited'
          ? 'Serveren har travlt. Prøver igen ved næste tjek.'
          : error === 'forbidden'
            ? 'Linket tilhører ikke denne browser. Lav et nyt link.'
            : `Serveren svarede ${response.status}.`,
    );
  }
}

/** Firefox: website content leaves the browser only with the user's data consent (asked at install). */
async function hasConsent() {
  try {
    return await ((globalThis as any).browser ?? (globalThis as any).chrome).permissions.contains({ data_collection: ['websiteContent'] });
  } catch {
    return true; // Chrome / older Firefox: no built-in data consent.
  }
}

let running: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = running.then(fn);
  running = run.catch(() => {});
  return run;
};

/** Upload the calendar from a background check's read. `force` uploads even when nothing changed. */
export function syncFeed(weeks: Week[], now = Date.now(), assignments?: unknown, { force = false, lease }: { force?: boolean; lease?: AccountLease } = {}) {
  return serial(async () => {
    const feed = await loadFeed();
    if (!feed.enabled || !feed.token || !feed.write) return { ok: false };
    if (!CLIENT_KEY) {
      await saveFeedStatus({ state: 'error', message: 'Denne udgave af Lectiomizer kan ikke lave kalenderlinks.' });
      return { ok: false };
    }
    if (!(await hasConsent())) {
      const message = 'Giv Lectiomizer lov til at sende indhold fra Lectio (Firefox: Indstillinger for tilføjelsen → Tilladelser).';
      await saveFeedStatus({ state: 'error', message });
      return { ok: false, message };
    }
    const built = buildFeed(weeks, await loadPrefs(), assignments, now);
    if ('problem' in built) {
      await saveFeedStatus({ state: 'error', message: built.problem });
      return { ok: false, message: built.problem };
    }
    const status = await loadFeedStatus();
    if (!force && status.hash === built.hash && status.state === 'ok' && Date.now() - (status.syncedAt ?? 0) < REFRESH_MS) return { ok: true, skipped: true };
    await saveFeedStatus({ state: 'syncing', message: '' });
    try {
      await assertCurrentLease(lease);
      await call('PUT', { token: feed.token, write: feed.write, ics: built.ics });
      await assertCurrentLease(lease);
      // The link may have been turned off or renewed while uploading.
      const after = await loadFeed();
      if (after.token !== feed.token || !after.enabled) return { ok: false };
      await saveFeedStatus({ state: 'ok', message: '', syncedAt: Date.now(), lessons: built.lessons, deadlines: built.deadlines, weeks: built.weeks, hash: built.hash });
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error && !/fetch|network|abort|timeout/i.test(error.message) ? error.message : 'Kunne ikke nå Lectiomizers server. Prøver igen ved næste tjek.';
      await saveFeedStatus({ state: 'error', message });
      return { ok: false, message };
    }
  });
}

/** Lectio couldn't be read for an upload the student asked for. */
export async function feedReadFailed(message: string) {
  await saveFeedStatus({ state: 'error', message: `Lectio kunne ikke læses: ${message}` });
  return { ok: false, message };
}

/** Turns the link on with fresh secrets (or keeps the existing ones). The caller then runs a check. */
export function enableFeed() {
  return serial(async () => {
    const feed = await loadFeed();
    if (feed.revocationPending) return { ok: false, message: 'Det gamle kalenderlink skal slettes først.' };
    const next = feed.token && feed.write ? { ...feed, enabled: true } : { enabled: true, token: newSecret(), write: newSecret() };
    await setItem(FEED_KEY, next);
    await setItem(FEED_STATUS_KEY, { state: 'syncing', message: '' } satisfies FeedStatus);
    return { ok: true };
  });
}

/** Deletes the feed on the server and forgets the link. `renew` makes a new link right away. */
export function disableFeed({ renew = false } = {}) {
  return serial(async () => {
    const feed = await loadFeed();
    if (feed.token && feed.write) {
      await setItem(FEED_KEY, { ...feed, enabled: false, revocationPending: true });
      try {
        await call('DELETE', { token: feed.token, write: feed.write });
      } catch {
        const message = 'Det gamle kalenderlink er ikke slettet på serveren. Forsøg igen.';
        await saveFeedStatus({ state: 'error', message });
        return { ok: false, message };
      }
    }
    await setItem(FEED_KEY, renew ? { enabled: true, token: newSecret(), write: newSecret() } : { enabled: false, token: '', write: '' });
    await setItem(FEED_STATUS_KEY, (renew ? { state: 'syncing', message: '' } : {}) satisfies FeedStatus);
    return { ok: true };
  });
}
