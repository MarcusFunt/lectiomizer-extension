// Where the phone app keeps what the extension keeps in storage.local (src/lib/storage.ts).
//
// Two homes, because the values are of two kinds:
//  * Preferences (UserDefaults on iOS, SharedPreferences on Android): settings, the sync
//    preferences, the assistant's account and tokens, the student's own ticks, drafts and
//    favourites. Small, and they must never go missing – unlike localStorage and IndexedDB,
//    which the system may empty when the phone runs low on space.
//  * Files in the app's own Library folder, one per key: the check's snapshot and notification
//    history, saved conversations, and the caches (offline pages, photo lists, Wrapped's
//    weeks). They run to megabytes, and Android rewrites every preference whenever one of
//    them changes.
// Both are private to the app and leave the phone only in the student's own device backup.
import { Preferences } from '@capacitor/preferences';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { StorageBackend } from '@/lib/storage';

export interface Home {
  store: 'prefs' | 'files';
  /** Kept in memory after the first read. Not the caches: they are big and read once in a while. */
  keep: boolean;
}

const HOMES: Array<[RegExp, Home]> = [
  // Big, but read on every page (the bell, the assistant's list).
  [/^(scheduleHistory|chatConversations)$/, { store: 'files', keep: true }],
  // lib/lectio/offline.ts pages, lib/photo-cache.ts lists, features/wrapped's weeks, the assistant's attached images.
  [/^(offline-page|photos|wrapped-weeks|chatImage):/, { store: 'files', keep: false }],
];
const DEFAULT_HOME: Home = { store: 'prefs', keep: true };

export const homeOf = (key: string): Home => HOMES.find(([pattern]) => pattern.test(key.replace(/^account:v1:\d+:\d+:/, '')))?.[1] ?? DEFAULT_HOME;

/** A key as a file name ("offline-page:681:1x2y" → "offline-page%3A681%3A1x2y.json"), and back. */
export const fileName = (key: string) => `${encodeURIComponent(key).replace(/[*'()!~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}.json`;
export function keyOfFile(name: string): string | null {
  if (!name.endsWith('.json')) return null;
  try {
    return decodeURIComponent(name.slice(0, -5));
  } catch {
    return null;
  }
}

/** One home: strings by key. */
export interface KeyValue {
  /** null when nothing is stored. */
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

const parse = (raw: string | null): unknown => {
  if (raw == null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined; // a write the phone never finished: as if nothing was stored
  }
};

export interface MobileStorage extends StorageBackend {
  /** Read every preference once, so the app's first render doesn't wait for them one by one. */
  warm(): Promise<void>;
}

export function createStorage(homes: Record<Home['store'], KeyValue>): MobileStorage {
  // The stored JSON text (null: nothing stored). Text rather than values, so every read
  // hands out its own copy, as extension storage does – a caller may change what it got.
  const memory = new Map<string, string | null>();
  let allPrefsKnown = false;
  const listeners = new Set<(key: string, value: unknown) => void>();
  // The app is the only writer, but two writes to one key must land in the order they were made.
  const queues = new Map<string, Promise<unknown>>();

  const inTurn = <T>(key: string, run: () => Promise<T>): Promise<T> => {
    const next = (queues.get(key) ?? Promise.resolve()).then(run, run);
    const settled = next.catch(() => {});
    queues.set(key, settled);
    settled.then(() => queues.get(key) === settled && queues.delete(key));
    return next;
  };

  const changed = (key: string, raw: string | null) => {
    if (!listeners.size) return;
    queueMicrotask(() => {
      for (const listener of listeners) {
        try {
          listener(key, parse(raw));
        } catch (error) {
          console.warn('Lectiomizer: en lytter på lageret fejlede', error);
        }
      }
    });
  };

  const read = async (key: string): Promise<string | null> => {
    const home = homeOf(key);
    await queues.get(key);
    if (home.keep && memory.has(key)) return memory.get(key)!;
    if (home.store === 'prefs' && allPrefsKnown) return null;
    const raw = await inTurn(key, () => homes[home.store].get(key));
    // Not over a value written while the read was on its way.
    if (home.keep && !memory.has(key)) memory.set(key, raw);
    return home.keep ? memory.get(key)! : raw;
  };

  return {
    async warm() {
      const keys = await homes.prefs.keys();
      await Promise.all(
        keys.map(async (key) => {
          const raw = await homes.prefs.get(key);
          if (!memory.has(key)) memory.set(key, raw);
        }),
      );
      allPrefsKnown = true;
    },
    async get(key) {
      return parse(await read(key));
    },
    async set(key, value) {
      if (value === undefined) return this.remove([key]);
      const home = homeOf(key);
      const raw = JSON.stringify(value);
      await inTurn(key, async () => {
        await homes[home.store].set(key, raw);
        if (home.keep) memory.set(key, raw);
        changed(key, raw);
      });
    },
    async remove(keys) {
      await Promise.all(
        keys.map((key) => {
          const home = homeOf(key);
          return inTurn(key, async () => {
            await homes[home.store].remove(key);
            if (home.keep) memory.set(key, null);
            changed(key, null);
          });
        }),
      );
    },
    async keys() {
      const [prefs, files] = await Promise.all([homes.prefs.keys(), homes.files.keys()]);
      return [...new Set([...prefs, ...files])];
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// ---------------------------------------------------------------- the two homes

const preferences: KeyValue = {
  get: async (key) => (await Preferences.get({ key })).value,
  set: (key, value) => Preferences.set({ key, value }),
  remove: (key) => Preferences.remove({ key }),
  keys: async () => (await Preferences.keys()).keys,
};

const FOLDER = 'store';
// Library: not shown in the Files app (iOS's Documents can be), and the app's files directory on Android.
const at = (key: string) => ({ path: `${FOLDER}/${fileName(key)}`, directory: Directory.Library });

const files: KeyValue = {
  async get(key) {
    try {
      const { data } = await Filesystem.readFile({ ...at(key), encoding: Encoding.UTF8 });
      return typeof data === 'string' ? data : await data.text();
    } catch {
      return null; // no such file
    }
  },
  async set(key, value) {
    await Filesystem.writeFile({ ...at(key), data: value, encoding: Encoding.UTF8, recursive: true });
  },
  async remove(key) {
    try {
      await Filesystem.deleteFile(at(key));
    } catch (error) {
      // The pinned Capacitor plugin's FileNotFound code. All other failures must reach the caller.
      if ((error as { code?: string } | null)?.code !== 'OS-PLUG-FILE-0008') throw error;
    }
  },
  async keys() {
    try {
      const { files: found } = await Filesystem.readdir({ path: FOLDER, directory: Directory.Library });
      return found.flatMap((file) => keyOfFile(file.name) ?? []);
    } catch {
      return []; // nothing written yet
    }
  },
};

export const mobileStorage = (): MobileStorage => createStorage({ prefs: preferences, files });
