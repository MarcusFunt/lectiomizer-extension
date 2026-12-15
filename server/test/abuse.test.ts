import { describe, expect, it } from 'vitest';
import { makeSession, SESSION_HEADER } from '../src/session.ts';
import { STUDENTS_PER_SESSION } from '../src/worker.ts';
import { PEPPER, setup } from './helpers.ts';

const SECRET = 'turnstile-secret';
/** A stand-in for siteverify that accepts the token "good" for our page and action. */
const siteverify = (async (_url: string, init: RequestInit) => {
  const form = init.body as FormData;
  const ok = form.get('secret') === SECRET && form.get('response') === 'good';
  return new Response(JSON.stringify(ok ? { success: true, hostname: 'lectiomizer.turtlezz.dk', action: 'vote' } : { success: false }));
}) as unknown as typeof fetch;

describe('made-up elev-ids', () => {
  it('limits how many students one IPv6 address votes as', async () => {
    const env = setup({ STUDENTS_PER_IP_V6: '2' });
    env.setIp('2001:db8::1');
    expect((await env.vote('1', 1)).status).toBe(200);
    expect((await env.vote('2', 1)).status).toBe(200);
    expect((await env.vote('3', 1)).status).toBe(429);
    // The same students may still change their votes.
    expect((await env.vote('1', -1, '222')).status).toBe(200);
    // IPv4 (a school behind one address) has its own, higher limit.
    env.setIp('10.0.0.9');
    expect((await env.vote('3', 1)).status).toBe(200);
  });

  it('limits votes per IPv6 address separately from IPv4', async () => {
    const env = setup({ VOTES_PER_HOUR_V6: '2' });
    env.setIp('2001:db8::2');
    expect((await env.vote('1', 1)).status).toBe(200);
    expect((await env.vote('1', 1, '222')).status).toBe(200);
    expect((await env.vote('1', 1, '333')).status).toBe(429);
  });
});

describe('Turnstile', () => {
  it('trades a good token for a session and turns away a bad one', async () => {
    const env = setup({ TURNSTILE: 'optional', TURNSTILE_SECRET: SECRET }, siteverify);
    expect((await env.call('POST', '/v1/session', { token: 'bad' })).status).toBe(403);
    const res = await env.call('POST', '/v1/session', { token: 'good' });
    expect(res.status).toBe(200);
    const { session, expiresAt } = (await res.json()) as { session: string; expiresAt: number };
    expect(expiresAt).toBeGreaterThan(Date.now());
    expect((await env.call('PUT', '/v1/vote', { schoolId: '681', teacherId: '1', studentId: '1', value: 1 }, { [SESSION_HEADER]: session })).status).toBe(200);
  });

  it.each([undefined, '', '  '])('refuses writes when verification is required but its secret is absent: %j', async (secret) => {
    const env = setup({ TURNSTILE: 'required', TURNSTILE_SECRET: secret }, siteverify);
    expect((await env.call('POST', '/v1/session', { token: 'good' })).status).toBe(503);
    expect((await env.vote('1', 1)).status).toBe(503);
  });

  it('still permits votes when verification has been deliberately disabled', async () => {
    const env = setup({ TURNSTILE: 'off' }, siteverify);
    expect((await env.vote('1', 1)).status).toBe(200);
  });

  it('optional: votes without a session pass, forged sessions do not', async () => {
    const env = setup({ TURNSTILE: 'optional', TURNSTILE_SECRET: SECRET }, siteverify);
    expect((await env.vote('1', 1)).status).toBe(200);
    const forged = (await makeSession('another-pepper-that-is-at-least-32-chars')).session;
    expect((await env.call('PUT', '/v1/vote', { schoolId: '681', teacherId: '1', studentId: '2', value: 1 }, { [SESSION_HEADER]: forged })).status).toBe(401);
  });

  it('required: no vote without a session, and a session votes as only a couple of students', async () => {
    const env = setup({ TURNSTILE: 'required', TURNSTILE_SECRET: SECRET }, siteverify);
    const res = await env.vote('1', 1);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'session' });
    const { session } = await makeSession(PEPPER);
    const vote = (studentId: string) => env.call('PUT', '/v1/vote', { schoolId: '681', teacherId: '1', studentId, value: 1 }, { [SESSION_HEADER]: session });
    for (let i = 1; i <= STUDENTS_PER_SESSION; i++) expect((await vote(String(i))).status).toBe(200);
    expect((await vote('99')).status).toBe(401);
  });

  it('rejects expired sessions', async () => {
    const env = setup({ TURNSTILE: 'required', TURNSTILE_SECRET: SECRET }, siteverify);
    const { session } = await makeSession(PEPPER, Date.now() - 2 * 60 * 60_000);
    expect((await env.call('PUT', '/v1/vote', { schoolId: '681', teacherId: '1', studentId: '1', value: 1 }, { [SESSION_HEADER]: session })).status).toBe(401);
  });
});
