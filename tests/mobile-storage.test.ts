import { describe, expect, it } from 'vitest';
import { createStorage, fileName, homeOf, keyOfFile, type KeyValue } from '@/mobile/storage';

/** A home in memory that counts its reads, with an optional delay to provoke races. */
function home(initial: Record<string, string> = {}, delay = 0) {
  const values = new Map(Object.entries(initial));
  const wait = () => (delay ? new Promise((resolve) => setTimeout(resolve, delay)) : Promise.resolve());
  const calls = { get: 0, set: [] as string[] };
  const store: KeyValue = {
    async get(key) {
      calls.get++;
      await wait();
      return values.get(key) ?? null;
    },
    async set(key, value) {
      await wait();
      calls.set.push(value);
      values.set(key, value);
    },
    async remove(key) {
      await wait();
      values.delete(key);
    },
    keys: async () => [...values.keys()],
  };
  return { values, calls, store };
}

describe('where a key lives', () => {
  it('keeps small and precious values in the preferences', () => {
    for (const key of ['settings', 'sync', 'chatAccount', 'chatgptRegistration', 'grantedHosts', 'offline-pages:681', 'home-layout:681:123', 'wrapped-opened:2026']) {
      expect(homeOf(key)).toEqual({ store: 'prefs', keep: true });
    }
  });

  it('keeps the check\'s history and the conversations in files, but at hand', () => {
    expect(homeOf('scheduleHistory')).toEqual({ store: 'files', keep: true });
    expect(homeOf('chatConversations')).toEqual({ store: 'files', keep: true });
  });

  it('keeps the caches in files and out of memory', () => {
    for (const key of ['offline-page:681:1x2y', 'photos:index:681', 'wrapped-weeks:681:123:2026']) expect(homeOf(key)).toEqual({ store: 'files', keep: false });
  });

  it('turns a key into a file name and back', () => {
    expect(fileName('offline-page:681:1x2y')).toBe('offline-page%3A681%3A1x2y.json');
    for (const key of ['photos:card:681:12', 'a/b\\c', 'æøå *(!)~\'', '..', 'wrapped-weeks:681:-:2026']) {
      const name = fileName(key);
      expect(name).not.toMatch(/[/\\:*]/);
      expect(keyOfFile(name)).toBe(key);
    }
    expect(keyOfFile('.DS_Store')).toBeNull();
    expect(keyOfFile('%E0%A4%A.json')).toBeNull();
  });
});

describe('the phone app\'s storage', () => {
  it('reads what is stored, and undefined when nothing is', async () => {
    const prefs = home({ settings: '{"theme":"dark"}' });
    const files = home({ [`scheduleHistory`]: '{"accounts":{}}' });
    const storage = createStorage({ prefs: prefs.store, files: files.store });
    expect(await storage.get('settings')).toEqual({ theme: 'dark' });
    expect(await storage.get('scheduleHistory')).toEqual({ accounts: {} });
    expect(await storage.get('sync')).toBeUndefined();
  });

  it('writes each key to its own home', async () => {
    const prefs = home();
    const files = home();
    const storage = createStorage({ prefs: prefs.store, files: files.store });
    await storage.set('settings', { theme: 'dark' });
    await storage.set('offline-page:681:a', { url: 'u', html: '<p>' });
    expect([...prefs.values.keys()]).toEqual(['settings']);
    expect([...files.values.keys()]).toEqual(['offline-page:681:a']);
    expect((await storage.keys()).sort()).toEqual(['offline-page:681:a', 'settings']);
  });

  it('hands out a fresh copy on every read', async () => {
    const storage = createStorage({ prefs: home().store, files: home().store });
    await storage.set('settings', { list: [1] });
    const first = (await storage.get('settings')) as { list: number[] };
    first.list.push(2);
    expect(await storage.get('settings')).toEqual({ list: [1] });
  });

  it('asks the phone only once for a kept value, and every time for a cache', async () => {
    const prefs = home({ settings: '1' });
    const files = home({ 'offline-page:681:a': '2' });
    const storage = createStorage({ prefs: prefs.store, files: files.store });
    await storage.get('settings');
    await storage.get('settings');
    expect(prefs.calls.get).toBe(1);
    await storage.get('offline-page:681:a');
    await storage.get('offline-page:681:a');
    expect(files.calls.get).toBe(2);
  });

  it('knows every preference after warming up', async () => {
    const prefs = home({ settings: '{"a":1}', sync: '{"interval":15}' });
    const storage = createStorage({ prefs: prefs.store, files: home().store });
    await storage.warm();
    const reads = prefs.calls.get;
    expect(await storage.get('settings')).toEqual({ a: 1 });
    expect(await storage.get('chatAccount')).toBeUndefined();
    expect(prefs.calls.get).toBe(reads);
    await storage.set('chatAccount', { connected: true });
    expect(await storage.get('chatAccount')).toEqual({ connected: true });
  });

  it('waits for committed writes to one key in order', async () => {
    const prefs = home({}, 5);
    const storage = createStorage({ prefs: prefs.store, files: home().store });
    const writes = [storage.set('sync', { n: 1 }), storage.set('sync', { n: 2 }), storage.set('sync', { n: 3 })];
    expect(await storage.get('sync')).toEqual({ n: 3 });
    await Promise.all(writes);
    expect(prefs.calls.set).toEqual(['{"n":1}', '{"n":2}', '{"n":3}']);
    expect(prefs.values.get('sync')).toBe('{"n":3}');
  });

  it('does not let a slow first read overwrite a newer write', async () => {
    const files = home({ scheduleHistory: '{"old":true}' }, 5);
    const storage = createStorage({ prefs: home().store, files: files.store });
    const reading = storage.get('scheduleHistory');
    await storage.set('scheduleHistory', { new: true });
    await reading;
    expect(await storage.get('scheduleHistory')).toEqual({ new: true });
  });

  it('reads a cache after the write before it', async () => {
    const files = home({}, 5);
    const storage = createStorage({ prefs: home().store, files: files.store });
    void storage.set('offline-page:681:a', { html: 'x' });
    expect(await storage.get('offline-page:681:a')).toEqual({ html: 'x' });
  });

  it('removes values, and treats undefined as a removal', async () => {
    const prefs = home({ settings: '1', sync: '2' });
    const storage = createStorage({ prefs: prefs.store, files: home().store });
    await storage.remove(['settings']);
    await storage.set('sync', undefined);
    expect(await storage.get('settings')).toBeUndefined();
    expect(await storage.get('sync')).toBeUndefined();
    expect(prefs.values.size).toBe(0);
  });

  it('tells listeners about every change, with their own copy, until they leave', async () => {
    const storage = createStorage({ prefs: home().store, files: home().store });
    const seen: Array<[string, unknown]> = [];
    const off = storage.onChange((key, value) => seen.push([key, value]));
    const value = { on: true };
    await storage.set('settings', value);
    await storage.remove(['settings']);
    await Promise.resolve();
    expect(seen).toEqual([['settings', { on: true }], ['settings', undefined]]);
    expect(seen[0][1]).not.toBe(value);
    off();
    await storage.set('settings', 1);
    await Promise.resolve();
    expect(seen).toHaveLength(2);
  });

  it('treats a half-written value as nothing stored', async () => {
    const storage = createStorage({ prefs: home({ settings: '{"theme":' }).store, files: home().store });
    expect(await storage.get('settings')).toBeUndefined();
  });
});
