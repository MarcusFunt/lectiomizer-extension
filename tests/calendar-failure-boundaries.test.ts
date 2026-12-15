import { describe, expect, it, vi } from 'vitest';
import { buildFeed } from '@/lib/sync/feed';
import { lessonToEvent, deadlineToEvent } from '@/lib/sync/events.js';
import { createClient, syncCalendar, syncDeadlines } from '@/lib/sync/google.js';
import { weeksFrom } from '@/lib/lectio/readers/schedule.js';
import type { Lesson } from '@/lib/sync/store';

const now = new Date(2026, 9, 5, 12).getTime();
const settings = { weeks: 2, cancelled: true, deadlines: true };
const weeks = (n = 2) => weeksFrom(new Date(now), n).map((w: { dates: string[] }) => ({ dates: w.dates, lessons: [] as Lesson[] }));
const lesson = (date: string, id = 'lesson-1') => ({ id, start: date + 'T09:00', end: date + 'T10:00', holds: ['Synthetic'] }) as Lesson;
type GoogleProperties = { extendedProperties: { private: Record<string, string> } };
const googleEvent = (date: string, id: string) => {
  const built = lessonToEvent(lesson(date, id))!;
  return { id: 'existing-' + id, start: built.body.start, extendedProperties: (built.body as typeof built.body & GoogleProperties).extendedProperties };
};

describe('complete calendar snapshots', () => {
  it('distinguishes a verified empty assignment list from unavailable input', () => {
    expect(buildFeed(weeks(), settings, [], now)).toMatchObject({ lessons: 0, deadlines: 0, weeks: 2 });
    for (const assignments of [undefined, null, {}, 'unavailable']) {
      expect(buildFeed(weeks(), settings, assignments, now)).toHaveProperty('problem');
    }
  });

  it.each([
    ['missing lesson list', (w: ReturnType<typeof weeks>[number]) => ({ dates: w.dates })],
    ['non-array lesson list', (w: ReturnType<typeof weeks>[number]) => ({ ...w, lessons: null })],
    ['truncated date range', (w: ReturnType<typeof weeks>[number]) => ({ ...w, dates: w.dates.slice(0, 1) })],
    ['wrong date in range', (w: ReturnType<typeof weeks>[number]) => ({ ...w, dates: [...w.dates.slice(0, -1), '2026-11-29'] })],
    ['a lesson in a different week', (w: ReturnType<typeof weeks>[number]) => ({ ...w, lessons: [lesson('2026-11-29')] })],
    ['looked up wrong week', (w: ReturnType<typeof weeks>[number]) => ({ ...w, dates: weeks(3)[2].dates })],
    ['failed input', (w: ReturnType<typeof weeks>[number]) => ({ ...w, error: 'offline' })],
  ])('does not replace a hosted feed on %s', (_fault, corrupt) => {
    const [first, second] = weeks();
    expect(buildFeed([first, corrupt(second) as typeof first], settings, [], now)).toHaveProperty('problem');
  });

  it('accepts complete weeks arriving out of order and ignores weeks outside range', () => {
    const [first, second, later] = weeks(3);
    const test = buildFeed([later, second, first], settings, [], now);
    expect(test).toMatchObject({ lessons: 0, deadlines: 0, weeks: 2 });
  });
});

describe('Google calendar boundaries using a fake transport', () => {
  it('adjusts only successfully read dates and preserves failed weeks, other events and deadlines', async () => {
    const [first, second] = weeks();
    const [okDay] = first.dates, [unknownDay] = second.dates;
    const valid = googleEvent(okDay, 'real-empty');
    const unknown = googleEvent(unknownDay, 'failed-week');
    const d = deadlineToEvent({ id: 'a', title: 'Synthetic deadline', deadline: '2026-10-28T15:00:00Z' })!;
    const deadline = { id: 'deadline', start: valid.start, extendedProperties: (d.body as typeof d.body & GoogleProperties).extendedProperties };
    const external = { id: 'personal', start: valid.start };
    const request = vi.fn(async (verb: string, _path: string) =>
      verb === 'GET' ? { items: [valid, unknown, deadline, external] } : null,
    );
    const options = { calendarId: 'demo', weeks: [first, { dates: second.dates, error: 'offline' }] };
    await expect(syncCalendar({ request }, options)).resolves.toMatchObject({ removed: 1 });
    expect(request.mock.calls.filter(([verb]) => verb !== 'GET')).toEqual([['DELETE', '/calendars/demo/events/existing-real-empty']]);
  });

  it.each([
    ['missing', undefined],
    ['not a list', null],
    ['invalid lesson times', [{ id: 'bad', start: 'invalid', end: 'invalid' }]],
  ])('never performs mutations when the only week’s lesson data is %s', async (_title, lessons) => {
    const [first] = weeks();
    const request = vi.fn(async () => ({ items: [googleEvent(first.dates[0], 'keep')] }));
    await expect(syncCalendar({ request }, { calendarId: 'demo', weeks: [{ ...first, lessons }] })).resolves.toMatchObject({ removed: 0, added: 0 });
    expect(request).not.toHaveBeenCalled();
  });

  it.each([undefined, null, {}])('refuses to infer no deadlines from %j', async (assignments) => {
    const request = vi.fn();
    await expect(syncDeadlines({ request }, { calendarId: 'demo', assignments, now })).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it('waits for all list pages before sending changes', async () => {
    const [first] = weeks();
    const request = vi.fn()
      .mockResolvedValueOnce({ items: [googleEvent(first.dates[0], 'first-page')], nextPageToken: 'next' })
      .mockRejectedValueOnce(new Error('second page unavailable'));
    await expect(syncCalendar({ request }, { calendarId: 'demo', weeks: [first] })).rejects.toThrow('second page');
    expect(request.mock.calls.map(([verb]) => verb)).toEqual(['GET', 'GET']);
    expect(request.mock.calls[1][2].query.pageToken).toBe('next');
  });

  it.each([400, 403, 404])('does not retry a permanent non-rate-limit HTTP %s', async (status) => {
    const fetch = vi.fn().mockResolvedValue(new Response('{}', { status }));
    const wait = vi.fn();
    const client = createClient({ getToken: async () => 'synthetic', fetch, wait });
    await expect(client.request('GET', '/calendars/demo')).rejects.toMatchObject({ status });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });

  it('renews a rejected token once and then stops', async () => {
    const fetch = vi.fn().mockImplementation(async () => new Response('{}', { status: 401 }));
    const getToken = vi.fn(async ({ refresh }) => refresh ? 'new' : 'old');
    const client = createClient({ getToken, fetch, wait: vi.fn() });
    await expect(client.request('GET', '/calendars/demo')).rejects.toMatchObject({ reconnect: true });
    expect(getToken.mock.calls).toEqual([[{ refresh: false }], [{ refresh: true }]]);
    expect(fetch.mock.calls.map(([, opts]) => opts.headers.Authorization)).toEqual(['Bearer old', 'Bearer new']);
  });

  it('bounds the backoff for a throttled read', async () => {
    const wait = vi.fn();
    const fetch = vi.fn().mockImplementation(async () => new Response('{}', { status: 429 }));
    const client = createClient({ getToken: async () => 'synthetic', fetch, wait });
    await expect(client.request('GET', '/calendars/demo')).rejects.toMatchObject({ status: 429 });
    expect(wait.mock.calls).toEqual([[500], [1000], [2000], [4000]]);
    expect(fetch).toHaveBeenCalledTimes(5);
  });
});

describe('calendar write failures without a live provider', () => {
  it.each([429, 500, 502, 503])('does not automatically replay a create (POST) after HTTP %s', async (status) => {
    const fetch = vi.fn().mockImplementation(async () => new Response('{}', { status }));
    const wait = vi.fn();
    const client = createClient({ getToken: async () => 'synthetic', fetch, wait });
    await expect(client.request('POST', '/calendars/demo/events', { body: { summary: 'Synthetic' } })).rejects.toMatchObject({ status });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });

  it('lets an idempotent update recover after a temporary server failure', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const wait = vi.fn();
    const client = createClient({ getToken: async () => 'synthetic', fetch, wait });
    await expect(client.request('PUT', '/calendars/demo/events/known', { body: { summary: 'Synthetic' } })).resolves.toBeNull();
    expect(wait).toHaveBeenCalledExactlyOnceWith(500);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('drains already-started writes before returning a failed sync and does not start additional ones', async () => {
    const [week] = weeks();
    const otherWrites = Promise.withResolvers<null>();
    const errorNow = Promise.withResolvers<null>();
    const writes = vi.fn().mockReturnValueOnce(errorNow.promise).mockReturnValue(otherWrites.promise);
    const request = vi.fn((verb: string) => verb === 'GET' ? Promise.resolve({ items: [] }) : writes());
    const desired = { ...week, lessons: Array.from({ length: 10 }, (_, i) => lesson(week.dates[0], String(i))) };
    let finished = false;
    const result = syncCalendar({ request }, { calendarId: 'demo', weeks: [desired] }).catch((error: unknown) => error)
      .then((outcome: unknown) => { finished = true; return outcome; });
    await vi.waitFor(() => expect(writes).toHaveBeenCalledTimes(4));
    try {
      errorNow.reject(new Error('one write failed'));
      await new Promise(resolve => setImmediate(resolve));
      expect(finished).toBe(false);
      expect(writes).toHaveBeenCalledTimes(4);
    } finally {
      otherWrites.resolve(null);
    }
    await expect(result).resolves.toMatchObject({ message: 'one write failed' });
    expect(writes).toHaveBeenCalledTimes(4);
  });
});
