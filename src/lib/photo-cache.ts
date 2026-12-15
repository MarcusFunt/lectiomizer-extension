// Lectio photos kept on this computer for up to a week. Lectio only lets the
// browser keep them for an hour (and then sends the whole file again), so the
// picture files go in the extension's own Cache Storage and the lists of who
// has which picture in storage.local. "Ryd cache" in Indstillinger empties both.
import { useEffect, useState } from 'react';
import { getItem, itemKeys, removeItems, setItem } from './storage';
import { lectioFetch } from './lectio/client';

export const PHOTO_MAX_AGE = 7 * 24 * 60 * 60_000;
const CACHE = 'lectio-photos-v1';
const SAVED_AT = 'x-lectiomizer-saved-at';

export const isFresh = (savedAt: number | undefined, now = Date.now(), maxAge = PHOTO_MAX_AGE) => !!savedAt && now - savedAt >= 0 && now - savedAt < maxAge;

const hasCacheStorage = () => typeof caches !== 'undefined';
const isLectioPhoto = (url: string) => /^https:\/\/(?:www\.)?lectio\.dk\/lectio\/\d+\/GetImage\.aspx\?/i.test(url);

// Many avatars mount at once: a few downloads at a time is plenty.
let active = 0;
const waiting: Array<() => void> = [];
async function limited<R>(fn: () => Promise<R>): Promise<R> {
  if (active >= 6) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

/** Object URLs handed out this session, so every avatar of one photo shares one blob. */
const objectUrls = new Map<string, Promise<string>>();

// Without Cache Storage still use the session gate and keep the blob for this run.
async function openCache(): Promise<Cache | null> {
  return hasCacheStorage() ? caches.open(CACHE).catch(() => null) : null;
}

async function load(url: string): Promise<string> {
  const cache = await openCache();
  const hit = await cache?.match(url);
  if (hit && isFresh(Number(hit.headers.get(SAVED_AT)))) return URL.createObjectURL(await hit.blob());
  return limited(async () => {
    const res = await lectioFetch(url);
    const type = res.headers.get('content-type') || '';
    // Logged out or an error page: show nothing rather than keeping it.
    if (!res.ok || !type.startsWith('image/')) throw new Error(`Lectio sendte ikke et billede (${res.status})`);
    const blob = await res.blob();
    await cache?.put(url, new Response(blob, { headers: { 'content-type': type, 'content-length': String(blob.size), [SAVED_AT]: String(Date.now()) } })).catch(() => {});
    return URL.createObjectURL(blob);
  });
}

/** A displayable URL for a Lectio photo: from the week-long cache when there, else downloaded and kept. */
export function cachedPhotoUrl(url: string): Promise<string> {
  if (!isLectioPhoto(url)) return Promise.resolve(url);
  let p = objectUrls.get(url);
  if (!p) {
    p = load(url).catch((error) => {
      objectUrls.delete(url);
      throw error;
    });
    objectUrls.set(url, p);
  }
  return p;
}

/**
 * The cached version of `url` once `enabled`. While it loads this is null;
 * a failed download leaves the avatar showing initials.
 */
export function useCachedPhoto(url: string | null | undefined, enabled = true): { src: string | null; failed: boolean } {
  const [state, setState] = useState<{ for: string; src: string | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!url || !enabled) return;
    let live = true;
    cachedPhotoUrl(url).then(
      (src) => live && setState({ for: url, src, failed: false }),
      () => live && setState({ for: url, src: null, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [url, enabled]);
  if (!url) return { src: null, failed: false };
  if (state?.for !== url) return { src: null, failed: false };
  return { src: state.src, failed: state.failed };
}

// ------------------------------------------------- small lists in storage.local

/** Storage keys used by the photo lists; all start with this. */
export const PHOTO_KEY_PREFIX = 'photos:';

export interface Stored<T> {
  savedAt: number;
  value: T;
}

export async function readStored<T>(key: string): Promise<T | null> {
  const stored = await getItem<Stored<T> | null>(PHOTO_KEY_PREFIX + key, null).catch(() => null);
  return stored && isFresh(stored.savedAt) ? stored.value : null;
}

export function writeStored<T>(key: string, value: T): Promise<void> {
  return setItem(PHOTO_KEY_PREFIX + key, { savedAt: Date.now(), value } satisfies Stored<T>).catch(() => {});
}

/** Every storage.local key that holds photo lists. */
const storedKeys = (): Promise<string[]> => itemKeys(PHOTO_KEY_PREFIX);

/** How many photos are kept, and roughly how much room they take. */
export async function photoCacheStats(): Promise<{ photos: number; bytes: number }> {
  if (!hasCacheStorage()) return { photos: 0, bytes: 0 };
  const cache = await caches.open(CACHE);
  let bytes = 0;
  const keys = await cache.keys();
  for (const req of keys) {
    const res = await cache.match(req);
    bytes += Number(res?.headers.get('content-length')) || 0;
  }
  return { photos: keys.length, bytes };
}

/** Forget every kept photo and photo list. */
export async function clearPhotoCache(): Promise<void> {
  for (const p of objectUrls.values()) p.then((u) => u.startsWith('blob:') && URL.revokeObjectURL(u)).catch(() => {});
  objectUrls.clear();
  if (hasCacheStorage()) await caches.delete(CACHE);
  await removeItems(await storedKeys());
}

/** Drop pictures and lists older than a week that nobody asked for again (once per session). */
let pruned = false;
export async function prunePhotoCache(now = Date.now()): Promise<void> {
  if (pruned) return;
  pruned = true;
  if (hasCacheStorage()) {
    const cache = await caches.open(CACHE);
    for (const req of await cache.keys()) {
      const res = await cache.match(req);
      if (!isFresh(Number(res?.headers.get(SAVED_AT)), now)) await cache.delete(req);
    }
  }
  const old: string[] = [];
  for (const key of await storedKeys()) {
    const stored = await getItem<Stored<unknown> | null>(key, null).catch(() => null);
    if (!isFresh(stored?.savedAt, now)) old.push(key);
  }
  await removeItems(old);
}
