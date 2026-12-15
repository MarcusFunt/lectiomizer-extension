// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createStorage } from '@/mobile/storage';
it('keeps the previous value and sends no change notification after a failed write', async () => {
  let value: string | null = '1';
  const home = {
    get: async () => value,
    set: async () => { throw new Error('disk full'); },
    remove: async () => { value = null; },
    keys: async () => ['settings'],
  };
  const storage = createStorage({ prefs: home, files: home });
  const listener = vi.fn();
  storage.onChange(listener);
  expect(await storage.get('settings')).toBe(1);
  await expect(storage.set('settings', 2)).rejects.toThrow('disk full');
  expect(await storage.get('settings')).toBe(1);
  expect(listener).not.toHaveBeenCalled();
});
