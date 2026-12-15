import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { weeksFrom } from '@/lib/lectio/readers/schedule.js';
import type { Lesson } from '@/lib/sync/store';

const fake = vi.hoisted(() => ({ data: new Map<string, unknown>(), send: vi.fn(), prefs: vi.fn(), consent: vi.fn() }));
vi.mock('@/lib/storage', () => ({ accountIsolationEnabled: () => false,
  getItem: async (key: string, fallback: unknown) => fake.data.get(key) ?? fallback,
  setItem: async (key: string, value: unknown) => { fake.data.set(key, value); },
}));
vi.mock('@/lib/http', () => ({ http: fake.send }));
vi.mock('@/lib/sync/store', () => ({ loadPrefs: fake.prefs }));

const now = new Date(2026, 9, 5, 12).getTime();
const week = () => ({ dates: weeksFrom(new Date(now), 1)[0].dates, lessons: [] as Lesson[] });
const prefKey = 'calendarFeed';
const statusKey = 'calendarFeedStatus';
const config = { enabled: true, token: 'synthetic-link', write: 'synthetic-write-key' };
const load = () => import('@/lib/sync/feed');
const accepted = () => new Response(null, { status: 204 });
const failure = (status: number, error: string) => new Response(JSON.stringify({ error }), { status });

describe('hosted feed upload with a fake provider and fake storage', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('WXT_VOTES_KEY', 'synthetic-client-key');
    vi.stubGlobal('browser', { permissions: { contains: fake.consent } });
    fake.data.clear();
    fake.data.set(prefKey, config);
    fake.send.mockReset().mockImplementation(async () => accepted());
    fake.prefs.mockReset().mockResolvedValue({ weeks: 1, cancelled: true, deadlines: true });
    fake.consent.mockReset().mockResolvedValue(true);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ['disabled', { ...config, enabled: false }],
    ['missing read secret', { ...config, token: '' }],
    ['missing write secret', { ...config, write: '' }],
  ])('does not contact the provider when %s', async (_title, value) => {
    fake.data.set(prefKey, value);
    const { syncFeed } = await load();
    await expect(syncFeed([week()], now, [])).resolves.toMatchObject({ ok: false });
    expect(fake.send).not.toHaveBeenCalled();
  });

  it('does not contact the provider if the necessary consent is denied', async () => {
    fake.consent.mockResolvedValue(false);
    const { syncFeed } = await load();
    await expect(syncFeed([week()], now, [])).resolves.toMatchObject({ ok: false });
    expect(fake.send).not.toHaveBeenCalled();
    expect(fake.data.get(statusKey)).toMatchObject({ state: 'error' });
  });

  it('does not replace a published snapshot after a missing assignment or missing lessons', async () => {
    fake.data.set(statusKey, { state: 'ok', hash: 'previous', syncedAt: now, weeks: 1 });
    const { syncFeed } = await load();
    await expect(syncFeed([week()], now, null)).resolves.toMatchObject({ ok: false });
    await expect(syncFeed([{ dates: week().dates }], now, [])).resolves.toMatchObject({ ok: false });
    expect(fake.send).not.toHaveBeenCalled();
    expect(fake.data.get(statusKey)).toMatchObject({ state: 'error', hash: 'previous', syncedAt: now });
  });

  it('publishes a complete snapshot once and skips an identical sync', async () => {
    const { syncFeed } = await load();
    await expect(syncFeed([week()], now, [])).resolves.toMatchObject({ ok: true });
    await expect(syncFeed([week()], now + 60_000, [])).resolves.toMatchObject({ ok: true, skipped: true });
    expect(fake.send).toHaveBeenCalledTimes(1);
    const [url, options] = fake.send.mock.calls[0];
    expect(url).toMatch(/^https:\/\/[^/]+\/v1\/feed$/);
    expect(options).toMatchObject({ method: 'PUT', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    expect(JSON.parse(options.body)).toMatchObject({ token: config.token, write: config.write, ics: expect.stringContaining('BEGIN:VCALENDAR') });
    expect(fake.data.get(statusKey)).toMatchObject({ state: 'ok', lessons: 0, deadlines: 0, weeks: 1 });
  });

  it.each([[413, 'too_large'], [429, 'rate_limited'], [403, 'forbidden'], [503, 'unavailable']] as const)(
    'leaves the previous successful snapshot markers intact after HTTP %s', async (status, error) => {
      fake.data.set(statusKey, { state: 'ok', hash: 'previous', syncedAt: now });
      fake.send.mockResolvedValueOnce(failure(status, error));
      const { syncFeed } = await load();
      await expect(syncFeed([week()], now, [])).resolves.toMatchObject({ ok: false });
      expect(fake.data.get(statusKey)).toMatchObject({ state: 'error', hash: 'previous', syncedAt: now });
      expect(fake.send).toHaveBeenCalledTimes(1);
    },
  );

  it('does not mark an old upload current if the feed was changed before its response', async () => {
    const response = Promise.withResolvers<Response>();
    fake.send.mockReturnValueOnce(response.promise);
    const { syncFeed } = await load();
    const uploading = syncFeed([week()], now, []);
    await vi.waitFor(() => expect(fake.send).toHaveBeenCalledTimes(1));
    fake.data.set(prefKey, { ...config, token: 'different-synthetic-link' });
    response.resolve(accepted());
    await expect(uploading).resolves.toMatchObject({ ok: false });
    expect(fake.data.get(statusKey)).not.toMatchObject({ state: 'ok' });
  });
});

describe('calendar link deletion and renewal', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('WXT_VOTES_KEY', 'synthetic-client-key');
    vi.stubGlobal('browser', { permissions: { contains: fake.consent } });
    fake.data.clear();
    fake.data.set(prefKey, config);
    fake.send.mockReset().mockImplementation(async () => accepted());
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it.each([false, true])('revokes the old link before %s renewal resets its credentials', async (renew) => {
    const { disableFeed } = await load();
    await expect(disableFeed({ renew })).resolves.toMatchObject({ ok: true });
    const [, options] = fake.send.mock.calls[0];
    expect(options).toMatchObject({ method: 'DELETE', credentials: 'omit', cache: 'no-store' });
    expect(JSON.parse(options.body)).toEqual({ token: config.token, write: config.write });
    expect(fake.data.get(prefKey)).toMatchObject({ enabled: renew, token: renew ? expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) : '' });
    expect(fake.data.get(prefKey)).not.toMatchObject({ token: config.token });
  });
  it('keeps the old revocation credentials after a failed deletion without updating the feed again', async () => {
    fake.send.mockResolvedValueOnce(failure(503, 'unavailable'));
    const { disableFeed, enableFeed, syncFeed } = await load();
    await expect(disableFeed({ renew: true })).resolves.toMatchObject({ ok: false });
    expect(fake.data.get(prefKey)).toMatchObject({ ...config, enabled: false, revocationPending: true });
    await expect(enableFeed()).resolves.toMatchObject({ ok: false });
    await expect(syncFeed([week()], now, [])).resolves.toMatchObject({ ok: false });
    expect(fake.send).toHaveBeenCalledTimes(1);
    await expect(disableFeed()).resolves.toMatchObject({ ok: true });
    expect(fake.data.get(prefKey)).toMatchObject({ enabled: false, token: '', write: '' });
    expect(fake.send.mock.calls.map(([, request]) => request.method)).toEqual(['DELETE', 'DELETE']);
  });

});
