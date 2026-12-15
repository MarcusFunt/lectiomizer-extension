// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPageLocks } from '@/lib/lectio/page-lock';

const base = 'https://www.lectio.dk/lectio/123/';
const home = base + 'forside.aspx';
const photo = base + 'GetImage.aspx?pictureid=1';
const schedule = base + 'SkemaNy.aspx';
const tick = () => vi.advanceTimersByTimeAsync(250);

function reply(url: string) {
  return Object.defineProperty(new Response('ok'), 'url', { value: url });
}

// Separate module state, as in the app tab and the background document. Both
// have access to the same Web Locks and browser cookie store.
async function context() {
  vi.resetModules();
  return import('@/lib/lectio/client');
}

describe('Lectio requests in the extension', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { locks: createPageLocks() });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('lets just one request renew a session even after a quick browser restart', async () => {
    localStorage.setItem('lectiomizer:lectioSessionAt', String(Date.now() - 60_000));
    const app = await context();
    const background = await context();
    const renewal = Promise.withResolvers<Response>();
    const http = vi.fn(async (url: string) => reply(url)).mockReturnValueOnce(renewal.promise);
    vi.stubGlobal('fetch', http);
    const all = [app.lectioFetch(home), background.lectioFetch(home), app.lectioFetch(schedule)];
    await tick();
    expect(http).toHaveBeenCalledTimes(1);
    renewal.resolve(reply(home));
    await tick();
    expect((await Promise.all(all)).map((r) => r.url)).toEqual([home, home, schedule]);
  });

  it.each([photo, home])('keeps requests serial even after a 200 from %s', async (url) => {
    const app = await context();
    const headers = Promise.withResolvers<Response>();
    const http = vi.fn(async (url: string) => reply(url)).mockReturnValueOnce(Promise.resolve(reply(url))).mockReturnValueOnce(headers.promise);
    vi.stubGlobal('fetch', http);
    await app.lectioFetch(url);
    const all = [app.lectioFetch(schedule), app.lectioFetch(home)];
    await tick();
    expect(http).toHaveBeenCalledTimes(2);
    headers.resolve(reply(schedule));
    await tick();
    await Promise.all(all);
    expect(http).toHaveBeenCalledTimes(3);
  });

  it('drops cancelled work but waits for a sent request to receive cookies before sending the next', async () => {
    const app = await context();
    const headers = Promise.withResolvers<Response>();
    const http = vi.fn(async (url: string, _init: RequestInit) => reply(url)).mockReturnValueOnce(headers.promise);
    vi.stubGlobal('fetch', http);
    const sent = new AbortController();
    const queued = new AbortController();
    const first = app.lectioFetch(photo, { signal: sent.signal }).catch((e) => e);
    await tick();
    const second = app.lectioFetch(schedule, { signal: queued.signal }).catch((e) => e);
    const last = app.lectioFetch(home);
    sent.abort();
    queued.abort();
    await tick();
    expect(http.mock.calls[0][1].signal?.aborted).toBeFalsy();
    expect(http).toHaveBeenCalledTimes(1);
    headers.resolve(reply(photo));
    await tick();
    expect(await first).toMatchObject({ name: 'AbortError' });
    expect(await second).toMatchObject({ name: 'AbortError' });
    expect((await last).url).toBe(home);
    expect(http.mock.calls.map(([url]) => url)).toEqual([photo, home]);
  });

  it('checks login against the network and sends a queued postback exactly once', async () => {
    const app = await context();
    const headers = Promise.withResolvers<Response>();
    const http = vi.fn(async (url: string, _init: RequestInit) => reply(url)).mockReturnValueOnce(headers.promise);
    vi.stubGlobal('fetch', http);
    const body = new URLSearchParams({ __EVENTTARGET: 'save' });
    const check = app.extensionTransport.request(home);
    const save = app.extensionTransport.request(schedule, { method: 'POST', body });
    await tick();
    expect(http).toHaveBeenCalledTimes(1);
    expect(http).toHaveBeenCalledWith(home, expect.objectContaining({ cache: 'no-store', credentials: 'include' }));
    headers.resolve(reply(home));
    await tick();
    await Promise.all([check, save]);
    expect(http).toHaveBeenCalledTimes(2);
    expect(http).toHaveBeenLastCalledWith(schedule, expect.objectContaining({ method: 'POST', body }));
  });

  it('releases the queue after a network error and before a large file finishes downloading', async () => {
    vi.stubGlobal('navigator', {}); // per-page fallback where Web Locks are unavailable
    const app = await context();
    const stream = new ReadableStream();
    const http = vi.fn(async (url: string) => reply(url)).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(new Response(stream));
    vi.stubGlobal('fetch', http);
    const failed = app.lectioFetch(home).catch((e) => e);
    const file = app.lectioFetch(base + 'dokumenthent.aspx');
    const page = app.lectioFetch(schedule);
    await tick();
    expect(await failed).toBeInstanceOf(TypeError);
    expect((await page).url).toBe(schedule);
    expect((await file).bodyUsed).toBe(false);
    await (await file).body?.cancel();
  });
});
