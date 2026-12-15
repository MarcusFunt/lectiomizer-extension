import { describe, expect, it, vi } from 'vitest';
import { checkSession, makeSession, SESSION_MS, TURNSTILE_ACTION, verifyTurnstile } from '../src/session.ts';

const now = 1_798_000_000_000;
const own = 'synthetic-instance-secret-only-used-in-tests';
const other = 'different-synthetic-instance-only-used-in-tests';
const host = 'lectiomizer.example';
const correct = { success: true, hostname: host, action: TURNSTILE_ACTION };
const mockResponse = (body: string, status = 200) =>
  vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { status }));

describe('Worker session validity boundaries', () => {
  it.each([
    [0, true], [1, true], [SESSION_MS - 1, true], [SESSION_MS, false], [SESSION_MS + 1, false],
  ] as const)('checks the exact lifetime boundary at %i ms', async (elapsed, valid) => {
    const { session, expiresAt } = await makeSession(own, now);
    expect(expiresAt).toBe(now + SESSION_MS);
    expect(Boolean(await checkSession(own, session, now + elapsed))).toBe(valid);
  });

  it('only accepts sessions from the expected configured instance', async () => {
    const { session } = await makeSession(own, now);
    expect(await checkSession(own, session, now)).not.toBeNull();
    expect(await checkSession(other, session, now)).toBeNull();
  });

  it('does not trust timestamps from a future clock', async () => {
    const { session } = await makeSession(own, now + 60_000);
    expect(await checkSession(own, session, now)).toBeNull();
  });

  it('gives independent nonce identities to simultaneous sessions', async () => {
    const sessions = await Promise.all(Array.from({ length: 12 }, () => makeSession(own, now)));
    const ids = await Promise.all(sessions.map(({ session }) => checkSession(own, session, now)));
    expect(ids.every(id => typeof id === 'string')).toBe(true);
    expect(new Set(ids).size).toBe(12);
  });
});

describe('Worker treats provider responses as untrusted data', () => {
  it.each([
    ['negative verdict', { ...correct, success: false }],
    ['unexpected success type', { ...correct, success: 'true' }],
    ['missing hostname', { success: true, action: TURNSTILE_ACTION }],
    ['different hostname', { ...correct, hostname: 'other.example' }],
    ['different purpose', { ...correct, action: 'demo' }],
    ['incomplete response', { success: true }],
    ['invalid JSON type', null],
  ])('rejects %s', async (_title, body) => {
    await expect(verifyTurnstile('synthetic-secret', 'synthetic-token', null, host, mockResponse(JSON.stringify(body)))).resolves.toBe(false);
  });

  it.each([401, 403, 429, 500, 503])('does not use a positive-looking response body after HTTP %s', async (status) => {
    const fetch = mockResponse(JSON.stringify(correct), status);
    await expect(verifyTurnstile('synthetic-secret', 'synthetic-token', null, host, fetch)).resolves.toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('accepts a positive result only for the expected purpose and hostname, once', async () => {
    const fetch = mockResponse(JSON.stringify(correct));
    await expect(verifyTurnstile('synthetic-secret', 'synthetic-token', null, host, fetch)).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    const options = fetch.mock.calls[0][1]!;
    expect(options.method).toBe('POST');
    expect((options.body as FormData).has('remoteip')).toBe(false);
  });
});
