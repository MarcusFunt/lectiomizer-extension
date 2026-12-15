import { describe, expect, it, vi } from 'vitest';
import { createStorage, type KeyValue } from '@/mobile/storage';
import { readFileSync } from 'node:fs';

function device(initial = '1') {
  const values = new Map([['settings', initial]]);
  const disk: KeyValue = {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => { values.set(key, value); },
    remove: async (key) => { values.delete(key); },
    keys: async () => [...values.keys()],
  };
  return disk;
}

describe('personal device persistence', () => {
  it('does not publish a rejected write or show it to later readers', async () => {
    const disk = device();
    const storage = createStorage({ prefs: disk, files: device() });
    await storage.warm();
    const observer = vi.fn();
    storage.onChange(observer);
    vi.spyOn(disk, 'set').mockRejectedValueOnce(new Error('disk full'));
    await expect(storage.set('settings', 2)).rejects.toThrow('disk full');
    expect(await storage.get('settings')).toBe(1);
    expect(observer).not.toHaveBeenCalled();
    await storage.set('settings', 3);
    expect(observer).toHaveBeenCalledExactlyOnceWith('settings', 3);
  });

  it('does not report a rejected delete as successful', async () => {
    const disk = device();
    const storage = createStorage({ prefs: disk, files: device() });
    await storage.warm();
    const observer = vi.fn();
    storage.onChange(observer);
    vi.spyOn(disk, 'remove').mockRejectedValueOnce(new Error('denied'));
    await expect(storage.remove(['settings'])).rejects.toThrow('denied');
    expect(await storage.get('settings')).toBe(1);
    expect(observer).not.toHaveBeenCalled();
  });

  it('does not export app storage through Android backup or device transfer', () => {
    const dir = 'android/app/src/main/res/xml/';
    const modern = readFileSync(dir + 'data_extraction_rules.xml', 'utf8');
    for (const kind of ['cloud-backup', 'device-transfer']) {
      const section = modern.split('<' + kind)[1]?.split('</' + kind + '>')[0] ?? '';
      expect(section).toContain('<exclude domain="file" path="."');
      expect(section).toContain('<exclude domain="sharedpref" path="."');
    }
    const legacy = readFileSync(dir + 'backup_rules.xml', 'utf8');
    expect(legacy).toContain('<exclude domain="file" path="."');
    expect(legacy).toContain('<exclude domain="sharedpref" path="."');
  });
});

describe('ordered writes under storage faults', () => {
  it.each(['settings', 'chatConversations', 'offline-page:123:v2:42:demo'])(
    'orders both writes to %s and notifies only after disk commits', async (key) => {
      const prefs = device();
      const files = device();
      const disk = key === 'settings' ? prefs : files;
      const started = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const set = disk.set.bind(disk);
      const spy = vi.spyOn(disk, 'set').mockImplementationOnce(async (name, value) => {
        started.resolve();
        await release.promise;
        await set(name, value);
      });
      const storage = createStorage({ prefs, files });
      const observer = vi.fn();
      storage.onChange(observer);
      const first = storage.set(key, { n: 1 });
      await started.promise;
      const second = storage.set(key, { n: 2 });
      const read = storage.get(key);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(observer).not.toHaveBeenCalled();
      release.resolve();
      await Promise.all([first, second]);
      expect(await read).toEqual({ n: 2 });
      expect(observer.mock.calls).toEqual([[key, { n: 1 }], [key, { n: 2 }]]);
    },
  );

  it('lets a subsequent delete commit after a failed queued write, without notifying the failed value', async () => {
    const disk = device();
    const storage = createStorage({ prefs: disk, files: device() });
    const observer = vi.fn();
    storage.onChange(observer);
    vi.spyOn(disk, 'set').mockRejectedValueOnce(new Error('disk full'));
    const write = storage.set('settings', 2);
    const remove = storage.remove(['settings']);
    await expect(write).rejects.toThrow('disk full');
    await remove;
    expect(await storage.get('settings')).toBeUndefined();
    expect(observer).toHaveBeenCalledExactlyOnceWith('settings', undefined);
  });

  it('returns independent JSON copies to readers', async () => {
    const storage = createStorage({ prefs: device(), files: device() });
    await storage.set('settings', { selected: ['one'] });
    const read = await storage.get('settings') as { selected: string[] };
    read.selected.push('unsaved');
    expect(await storage.get('settings')).toEqual({ selected: ['one'] });
  });

  it('reads back the last committed data in a new storage instance', async () => {
    const homes = { prefs: device(), files: device() };
    const storage = createStorage(homes);
    const fileKey = 'chatConversations';
    await storage.set('settings', { demo: true });
    await storage.set(fileKey, [{ title: 'Synthetic' }]);
    const restarted = createStorage(homes);
    await restarted.warm();
    expect(await restarted.get('settings')).toEqual({ demo: true });
    expect(await restarted.get(fileKey)).toEqual([{ title: 'Synthetic' }]);
  });
});
