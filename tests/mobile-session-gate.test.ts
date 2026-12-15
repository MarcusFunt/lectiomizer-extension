// @vitest-environment jsdom
// The session gate (lib/lectio/client.ts) as the phone app runs it: its own lock, native
// HTTP swapped in, and nothing remembered from the last run of the app.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Client = typeof import('@/lib/lectio/client');

const forside = 'https://www.lectio.dk/lectio/123/forside.aspx';
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** A native HTTP stand-in whose answers the test lets through one by one. */
function slowLectio() {
  const waiting: Array<{ url: string; answer: (landed?: string) => void }> = [];
  const http = ((input: string) =>
    new Promise<Response>((resolve) => {
      waiting.push({
        url: input,
        answer: (landed = input) => {
          const response = new Response('<html></html>');
          Object.defineProperty(response, 'url', { value: landed });
          resolve(response);
        },
      });
    })) as unknown as typeof fetch;
  return { http, waiting };
}

describe('the session gate in the phone app', () => {
  let client: Client;
  beforeEach(async () => {
    vi.stubEnv('MODE', 'mobile');
    vi.resetModules();
    // A timestamp left by an earlier run must never be treated as a live session.
    localStorage.setItem('lectiomizer:lectioSessionAt', String(Date.now() - 60_000));
    client = await import('@/lib/lectio/client');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it('sends the first request after a start alone, then the rest side by side', async () => {
    const lectio = slowLectio();
    client.setLectioHttp(lectio.http);
    const all = [client.lectioFetch(forside), client.lectioFetch(`${forside}?a`), client.lectioFetch(`${forside}?b`)];
    await tick(250);
    expect(lectio.waiting.map((w) => w.url)).toEqual([forside]);
    lectio.waiting[0].answer();
    await tick(250);
    expect(lectio.waiting).toHaveLength(3);
    lectio.waiting[1].answer();
    lectio.waiting[2].answer();
    expect((await Promise.all(all)).map((r) => r.url)).toEqual([forside, `${forside}?a`, `${forside}?b`]);
    expect(localStorage.getItem('lectiomizer:lectioSessionAt')).not.toBe(String(Date.now()));
  });

  it.each(['a photo', 'a login redirect'])('sends one at a time after %s', async (scenario) => {
    vi.useFakeTimers();
    try {
      const lectio = slowLectio();
      client.setLectioHttp(lectio.http);
      const request = async (url: string, landed = url) => {
        const response = client.lectioFetch(url);
        await vi.advanceTimersByTimeAsync(100);
        lectio.waiting.shift()!.answer(landed);
        await response;
      };
      if (scenario === 'a photo') {
        await request(forside.replace('forside', 'GetImage'));
      } else {
        await request(forside); // known to be signed in before the redirect
        await request(forside, forside.replace('forside', 'login'));
      }
      const both = [client.lectioFetch(forside), client.lectioFetch(forside)];
      await vi.advanceTimersByTimeAsync(250);
      expect(lectio.waiting).toHaveLength(1);
      lectio.waiting.shift()!.answer();
      await vi.advanceTimersByTimeAsync(250);
      lectio.waiting.shift()!.answer();
      await Promise.all(both);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps sending one at a time while requests land on the login page', async () => {
    const lectio = slowLectio();
    client.setLectioHttp(lectio.http);
    const all = [client.lectioFetch(forside), client.lectioFetch(`${forside}?a`)];
    await tick(250);
    expect(lectio.waiting).toHaveLength(1);
    lectio.waiting[0].answer('https://www.lectio.dk/lectio/123/login.aspx?prevurl=forside.aspx');
    await tick(250);
    expect(lectio.waiting).toHaveLength(2);
    lectio.waiting[1].answer();
    await Promise.all(all);
  });

  it('holds every request while the in-app browser is on Lectio, and sends the next one alone', async () => {
    const lectio = slowLectio();
    client.setLectioHttp(lectio.http);
    // A session that is known to be alive.
    const first = client.lectioFetch(forside);
    await tick(100);
    lectio.waiting[0].answer();
    await first;

    let close!: () => void;
    const browser = client.lectioAlone(() => new Promise<string>((resolve) => (close = () => resolve('closed'))));
    await tick();
    const during = [client.lectioFetch(`${forside}?a`), client.lectioFetch(`${forside}?b`)];
    await tick(250);
    expect(lectio.waiting).toHaveLength(1); // nothing new went out
    close();
    expect(await browser).toBe('closed');
    await tick(250);
    expect(lectio.waiting).toHaveLength(2); // one alone: the session is unknown again
    lectio.waiting[1].answer();
    await tick(250);
    expect(lectio.waiting).toHaveLength(3);
    lectio.waiting[2].answer();
    await Promise.all(during);
  });

  it('also sends one alone when the others queued up before the browser got its turn', async () => {
    const lectio = slowLectio();
    client.setLectioHttp(lectio.http);
    const first = client.lectioFetch(forside);
    await tick(100);
    lectio.waiting[0].answer();
    await first;

    // A request is out, the browser waits for it, and two more arrive believing the session is alive.
    const out = client.lectioFetch(`${forside}?out`);
    await tick(100);
    let close!: () => void;
    const browser = client.lectioAlone(() => new Promise<void>((resolve) => (close = resolve)));
    const queued = [client.lectioFetch(`${forside}?a`), client.lectioFetch(`${forside}?b`)];
    await tick(100);
    lectio.waiting[1].answer();
    await out;
    await tick(250);
    expect(lectio.waiting).toHaveLength(2);
    close();
    await browser;
    await tick(250);
    expect(lectio.waiting).toHaveLength(3);
    lectio.waiting[2].answer();
    await tick(250);
    expect(lectio.waiting).toHaveLength(4);
    lectio.waiting[3].answer();
    await Promise.all(queued);
  });

  it('waits for the requests already out before the browser opens', async () => {
    const lectio = slowLectio();
    client.setLectioHttp(lectio.http);
    const first = client.lectioFetch(forside);
    await tick(100);
    let opened = false;
    const browser = client.lectioAlone(async () => {
      opened = true;
    });
    await tick(50);
    expect(opened).toBe(false);
    lectio.waiting[0].answer();
    await first;
    await browser;
    expect(opened).toBe(true);
  });
});

describe('mobile clock and cancellation boundaries', () => {
  let client: Client;
  const time = new Date('2026-12-15T10:00:00Z').getTime();
  beforeEach(async () => {
    vi.stubEnv('MODE', 'mobile');
    vi.useFakeTimers();
    vi.setSystemTime(time);
    vi.resetModules();
    client = await import('@/lib/lectio/client');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([
    ['one second inside freshness', 14 * 60_000 + 59_000, 2],
    ['exactly expired', 15 * 60_000, 1],
    ['well after device sleep', 3 * 60 * 60_000, 1],
    ['clock moved backwards', -2_000, 1],
  ] as const)('handles %s without racing the next renewal', async (_title, elapsed, expectedInFlight) => {
    const lectio = slowLectio();
    client.setLectioHttp(lectio.http);
    const first = client.lectioFetch(forside);
    await vi.advanceTimersByTimeAsync(80);
    lectio.waiting[0].answer();
    await first;
    vi.setSystemTime(time + elapsed);
    const results = [client.lectioFetch(forside + '?one'), client.lectioFetch(forside + '?two')];
    await vi.advanceTimersByTimeAsync(300);
    expect(lectio.waiting.length - 1).toBe(expectedInFlight);
    lectio.waiting[1].answer();
    await vi.advanceTimersByTimeAsync(300);
    lectio.waiting[2].answer();
    await expect(Promise.all(results)).resolves.toHaveLength(2);
  });

  it('does not send an aborted queued write after the in-app browser closes', async () => {
    const lectio = slowLectio();
    client.setLectioHttp(lectio.http);
    const holding = Promise.withResolvers<void>();
    const browser = client.lectioAlone(() => holding.promise);
    const abort = new AbortController();
    const pending = client.lectioFetch(forside + '?cancelled', { method: 'POST', signal: abort.signal }).catch(e => e);
    abort.abort();
    await vi.advanceTimersByTimeAsync(120);
    expect(lectio.waiting).toHaveLength(0);
    holding.resolve();
    await browser;
    await vi.advanceTimersByTimeAsync(120);
    expect(await pending).toMatchObject({ name: 'AbortError' });
    expect(lectio.waiting).toHaveLength(0);
    const fresh = client.lectioFetch(forside);
    await vi.advanceTimersByTimeAsync(100);
    lectio.waiting[0].answer();
    await expect(fresh).resolves.toHaveProperty('url', forside);
  });

  it('releases the exclusive gate after an in-app browser failure', async () => {
    const lectio = slowLectio();
    client.setLectioHttp(lectio.http);
    const failed = client.lectioAlone(async () => { throw new Error('injected browser error'); }).catch((e: unknown) => e);
    const queued = client.lectioFetch(forside);
    await vi.advanceTimersByTimeAsync(100);
    expect(await failed).toMatchObject({ message: 'injected browser error' });
    expect(lectio.waiting).toHaveLength(1);
    lectio.waiting[0].answer();
    await expect(queued).resolves.toHaveProperty('url', forside);
  });
});
