import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ settings: vi.fn(), due: vi.fn() }));
vi.mock('wxt/browser', () => ({ browser: {} }));
vi.mock('@/lib/storage', () => ({ accountIsolationEnabled: () => false,  getItem: mocks.settings }));
vi.mock('@/lib/sync/store', () => ({
  loadPrefs: async () => ({ weeks: 4 }),
  loadHistory: async () => ({ accounts: {} }),
  isCheckDue: mocks.due,
  updateHistory: async () => {},
  typeEnabled: () => false,
}));
vi.mock('@/lib/sync/calendar', () => ({ syncToGoogle: vi.fn() }));
vi.mock('@/lib/sync/feed', () => ({ loadFeed: vi.fn(), syncFeed: vi.fn() }));
import { runCheck } from '@/lib/sync/check';

describe('Lectio check coordination', () => {
  beforeEach(() => { mocks.settings.mockReset(); mocks.due.mockReset().mockReturnValue(true); });

  it('coalesces overlapping triggers even while waiting for settings', async () => {
    let supplySettings!: (value: { school: { id: string } }) => void;
    mocks.settings.mockReturnValue(new Promise((resolve) => { supplySettings = resolve; }));
    const reader = vi.fn(async () => ({ error: 'Offline' }));
    const onOpen = runCheck(reader, { onOpen: true });
    const manual = runCheck(reader, { force: true });
    supplySettings({ school: { id: '123' } });
    await Promise.all([onOpen, manual]);
    expect(reader).toHaveBeenCalledTimes(1);
    expect(mocks.settings).toHaveBeenCalledTimes(1);
  });

  it('does not swallow a forced check when the automatic check skips', async () => {
    mocks.settings.mockResolvedValue({ school: { id: '123' } });
    mocks.due.mockImplementation((_prefs, _checkedAt, options) => options.force);
    const reader = vi.fn(async () => ({ error: 'Offline' }));
    const first = runCheck(reader, { onOpen: true });
    const manual = runCheck(reader, { force: true });
    await expect(first).resolves.toMatchObject({ skipped: true });
    await expect(manual).resolves.toMatchObject({ ok: false, message: 'Offline' });
    expect(reader).toHaveBeenCalledTimes(1);
  });

  it('allows the next check after a failed settings read', async () => {
    mocks.settings.mockRejectedValueOnce(new Error('Storage unavailable')).mockResolvedValueOnce({ school: { id: '123' } });
    const reader = vi.fn(async () => ({ error: 'Offline' }));
    await expect(runCheck(reader)).rejects.toThrow('Storage unavailable');
    await expect(runCheck(reader)).resolves.toMatchObject({ ok: false, message: 'Offline' });
    expect(reader).toHaveBeenCalledTimes(1);
  });
});
