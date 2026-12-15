// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StorageBackend } from '@/lib/storage';

const url = 'https://www.lectio.dk/lectio/111/OpgaverElev.aspx';
const home = 'https://www.lectio.dk/lectio/111/forside.aspx';
const owner = { school: '111', student: '42' };
const other = { school: '111', student: '43' };
const marker = (id: string) => '<meta name="msapplication-starturl" content="SkemaNy.aspx?type=elev&elevid=' + id + '">';
const response = (href: string, text: string, status = 200) =>
  Object.defineProperty(new Response(text, { status }), 'url', { value: href });

function disk(seed: Record<string, unknown> = {}) {
  const values = new Map(Object.entries(seed));
  const listeners = new Set<(key: string, value: unknown) => void>();
  const backend = {
    get: async (key: string) => structuredClone(values.get(key)),
    set: async (key: string, value: unknown) => { values.set(key, structuredClone(value)); for (const listener of listeners) listener(key, value); },
    remove: async (keys: string[]) => { for (const key of keys) values.delete(key); },
    keys: async () => [...values.keys()],
    onChange: (listener: (key: string, value: unknown) => void) => { listeners.add(listener); return () => listeners.delete(listener); },
  } satisfies StorageBackend;
  return { values, backend };
}

async function start(backend: StorageBackend) {
  vi.resetModules();
  const storage = await import('@/lib/storage');
  storage.setStorageBackend(backend);
  storage.enableAccountIsolation();
  const auth = await import('@/lib/lectio/device-account');
  const net = await import('@/lib/lectio/client');
  net.setTransport(net.extensionTransport);
  return { storage, auth, net };
}

beforeEach(() => vi.restoreAllMocks());

describe('remembered account and operation lifetimes', () => {
  it('does not adopt old account data with no known owner and keeps new data scoped after a restart', async () => {
    const data = disk({ chatConversations: ['legacy'], calendarFeed: { enabled: true }, settings: { theme: 'dark' } });
    const first = await start(data.backend);
    expect(await first.storage.getItem('chatConversations', [])).toEqual([]);
    await expect(first.storage.setItem('chatConversations', ['new'])).rejects.toThrow();
    await first.auth.bindOwner(owner, true);
    expect(await first.storage.getItem('calendarFeed', null)).toBeNull();
    await first.storage.setItem('chatConversations', ['current']);
    const second = await start(data.backend);
    expect(await second.storage.getItem('settings', {})).toEqual({ theme: 'dark' });
    expect(await second.storage.getItem('chatConversations', [])).toEqual(['current']);
    expect(data.values.get('chatConversations')).toEqual(['legacy']);
    expect(await second.storage.itemKeys('chat')).toEqual(['chatConversations']);
  });

  it.each([other, { school: '112', student: '42' }])('refuses another remembered student or school after reopening: %j', async (identity) => {
    const data = disk();
    const first = await start(data.backend);
    const lease = await first.auth.bindOwner(owner, true);
    const reopened = await start(data.backend);
    await expect(reopened.auth.bindOwner(identity, true)).rejects.toMatchObject({ mismatch: true });
    await expect(reopened.auth.assertCurrentLease(lease)).rejects.toThrow();
    expect(await reopened.auth.deviceLease()).toMatchObject({ ...owner, active: false });
    await expect(reopened.auth.bindOwner(owner)).rejects.toThrow();
    const back = await reopened.auth.bindOwner(owner, true);
    expect(back.revision).not.toBe(lease.revision);
  });

  it('rejects a foreground proof which was still in progress when the session was invalidated', async () => {
    const data = disk();
    const { auth } = await start(data.backend);
    const before = await auth.bindOwner(owner, true);
    await auth.invalidateOwner(before);
    await expect(auth.bindOwner(owner, true, before)).rejects.toThrow();
    expect((await auth.deviceLease())?.active).toBe(false);
  });

  it('does not allow a previous lease to invalidate a newer one', async () => {
    const { auth } = await start(disk().backend);
    const before = await auth.bindOwner(owner, true);
    await auth.invalidateOwner(before);
    const later = await auth.bindOwner(owner, true);
    await auth.invalidateOwner(before);
    expect(await auth.deviceLease()).toEqual(later);
  });

  it('does not disclose results of an older normal read once the lease changes', async () => {
    const { auth, net } = await start(disk().backend);
    const before = await auth.bindOwner(owner, true);
    const sent = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<Response>();
    net.setLectioHttp(vi.fn(() => { sent.resolve(); return pending.promise; }));
    const operation = net.getPage(url);
    const seen = operation.catch(error => error);
    await sent.promise;
    await auth.invalidateOwner(before);
    await auth.bindOwner(owner, true);
    pending.resolve(response(url, marker(owner.student) + '<p>late</p>'));
    expect(await seen).toMatchObject({ name: 'DeviceAccountError' });
  });

  it('does not send a stale form once the lease changes', async () => {
    const { auth, net } = await start(disk().backend);
    const first = await auth.bindOwner(owner, true);
    const transport = vi.fn(async (_href: URL | RequestInfo, _init?: RequestInit) =>
      response(url, marker(owner.student) + '<form id="aspnetForm" action="' + url + '"></form>'),
    );
    net.setLectioHttp(transport);
    const doc = await net.getPage(url);
    await auth.invalidateOwner(first);
    await auth.bindOwner(owner, true);
    await expect(net.postback(doc, { target: 'save' })).rejects.toThrow();
    expect(transport.mock.calls.map(([, options]) => options?.method)).toEqual(['GET']);
  });

  it('does not send a current form if a new live check returns a different student', async () => {
    const { auth, net } = await start(disk().backend);
    await auth.bindOwner(owner, true);
    const transport = vi.fn(async (href: URL | RequestInfo, _init?: RequestInit) =>
      href === home ? response(home, marker(other.student))
        : response(url, marker(owner.student) + '<form id="aspnetForm" action="' + url + '"></form>'),
    );
    net.setLectioHttp(transport);
    const doc = await net.getPage(url);
    await expect(net.postback(doc, { target: 'save' })).rejects.toMatchObject({ mismatch: true });
    expect(transport.mock.calls.every(([, options]) => options?.method !== 'POST')).toBe(true);
    expect((await auth.deviceLease())?.active).toBe(false);
  });
  it('does not send a write whose lease expired while it waited for the transport', async () => {
    const { auth, net } = await start(disk().backend);
    const lease = await auth.bindOwner(owner, true);
    const entered = Promise.withResolvers<void>();
    const block = Promise.withResolvers<Response>();
    const fetch = vi.fn(async (_input: URL | RequestInfo, _init?: RequestInit) => {
      entered.resolve();
      return block.promise;
    });
    net.setLectioHttp(fetch);
    const first = net.lectioFetch(home);
    await entered.promise;
    const queued = net.lectioFetch(url, { method: 'POST' }, lease).catch(error => error);
    await auth.invalidateOwner(lease);
    block.resolve(response(home, marker(owner.student)));
    await first;
    expect(await queued).toMatchObject({ name: 'DeviceAccountError' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

});


describe('account verification during a temporary service failure', () => {
  it.each([408, 429, 500, 502, 503, 504])('preserves the current account after HTTP %s while refusing the operation', async (status) => {
    const { auth, net } = await start(disk().backend);
    const lease = await auth.bindOwner(owner, true);
    net.setLectioHttp(vi.fn()
      .mockResolvedValueOnce(response(home, 'Unavailable', status))
      .mockResolvedValueOnce(response(home, marker(owner.student))));
    await expect(net.freshLectioOwner(owner.school, lease)).rejects.toMatchObject({ name: 'LectioHttpError', status });
    expect(await auth.deviceLease()).toEqual(lease);
    await expect(net.freshLectioOwner(owner.school, lease)).resolves.toEqual(lease);
  });

  it.each([401, 403, 302])('still invalidates the account when login is rejected with HTTP %s', async (status) => {
    const { auth, net } = await start(disk().backend);
    const lease = await auth.bindOwner(owner, true);
    net.setLectioHttp(vi.fn().mockResolvedValue(response(home, '', status)));
    await expect(net.freshLectioOwner(owner.school, lease)).rejects.toMatchObject({ name: 'NotLoggedInError' });
    expect(await auth.deviceLease()).toMatchObject({ active: false });
  });
});
