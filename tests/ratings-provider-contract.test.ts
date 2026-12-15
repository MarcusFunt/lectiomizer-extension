// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ send: vi.fn(), token: vi.fn(), contains: vi.fn(), request: vi.fn() }));
vi.mock('@/lib/http', () => ({ http: fake.send }));
vi.mock('@/lib/turnstile', () => ({ turnstileToken: fake.token }));
vi.mock('@/lib/storage', () => ({ accountIsolationEnabled: () => false,  isExtension: true, extApi: { permissions: fake } }));

const ids = { schoolId: '123', teacherId: '8', studentId: '42' };
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
const session = (value: string) => json({ session: value, expiresAt: Date.now() + 300_000 });
const tally = () => json({ score: null, myVote: 1 });
const lib = () => import('@/lib/votes');

beforeEach(() => {
  vi.resetModules();
  for (const mock of Object.values(fake)) mock.mockReset();
  fake.token.mockResolvedValue('synthetic');
});
afterEach(() => vi.unstubAllEnvs());

describe.each(['teacher', 'room'] as const)('%s rating with mocked consent and provider', kind => {
  it('coalesces independent rating requests while waiting for verification', async () => {
    const pending = Promise.withResolvers<string>();
    fake.token.mockReturnValue(pending.promise);
    fake.send.mockResolvedValueOnce(session('paired')).mockImplementation(async () => tally());
    const { castVote } = await lib();
    const first = castVote({ ...ids, kind }, 1);
    const second = castVote({ ...ids, kind, teacherId: '9' }, 1);
    await vi.waitFor(() => expect(fake.token).toHaveBeenCalledTimes(1));
    pending.resolve('synthetic');
    await expect(Promise.all([first, second])).resolves.toEqual([{ score: null, myVote: 1 }, { score: null, myVote: 1 }]);
    expect(fake.send).toHaveBeenCalledTimes(3);
    const writes = fake.send.mock.calls.slice(1);
    for (const [, init] of writes) {
      expect(init).toMatchObject({ method: 'PUT', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { 'X-Lectiomizer-Session': 'paired' } });
      expect(JSON.parse(init.body)).toHaveProperty(kind === 'room' ? 'roomId' : 'teacherId');
    }
  });

  it('checks one renewed session after explicit session rejection', async () => {
    fake.send.mockResolvedValueOnce(session('first')).mockResolvedValueOnce(json({ error: 'session' }, 401))
      .mockResolvedValueOnce(session('second')).mockResolvedValueOnce(tally());
    const { castVote } = await lib();
    await expect(castVote({ ...ids, kind }, 1)).resolves.toEqual({ score: null, myVote: 1 });
    expect(fake.token).toHaveBeenCalledTimes(2);
    expect(fake.send.mock.calls.filter(([, init]) => init.method === 'PUT').map(([, init]) => init.headers['X-Lectiomizer-Session']))
      .toEqual(['first', 'second']);
  });

  it.each([429, 503])('does not automatically repeat an ambiguous HTTP %s write', async (status) => {
    fake.send.mockResolvedValueOnce(session('paired')).mockResolvedValueOnce(json({ error: 'unavailable' }, status));
    const { castVote } = await lib();
    await expect(castVote({ ...ids, kind }, 1)).rejects.toThrow();
    expect(fake.send.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1);
  });
});

it('preserves explicit permission denial without trying the compatibility route', async () => {
  fake.contains.mockResolvedValue(false);
  fake.request.mockResolvedValue(false);
  const { hasVotesPermissions, requestVotesPermissions } = await lib();
  await expect(hasVotesPermissions()).resolves.toBe(false);
  await expect(requestVotesPermissions()).resolves.toBe(false);
  expect(fake.contains).toHaveBeenCalledTimes(1);
  expect(fake.request).toHaveBeenCalledTimes(1);
  expect(fake.send).not.toHaveBeenCalled();
});
