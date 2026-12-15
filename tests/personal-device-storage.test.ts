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
