// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSavedPage, savePage, clearSavedPages } from '@/lib/lectio/offline';
import { parseDocument, NotLoggedInError, LectioHttpError } from '@/lib/lectio/client';
import { isUnreachable } from '@/lib/lectio/offline';
import { getItem, setItem, setStorageBackend, type StorageBackend } from '@/lib/storage';

const school = '123';
const url = 'https://www.lectio.dk/lectio/123/forside.aspx';
const indexKey = 'offline-pages:123:v2';
const init = (text = 'Student A') => parseDocument('<p id="marker">' + text + '</p>', url);
type Index = { owner: string | null; entries: { key: string; url: string; hash: string }[] };
const index = () => getItem<Index>(indexKey, { owner: null, entries: [] });

function fakeStore() {
  const values = new Map<string, unknown>();
  const backend = {
    get: vi.fn(async (key: string) => values.get(key)),
    set: vi.fn(async (key: string, value: unknown) => { values.set(key, value); }),
    remove: vi.fn(async (keys: string[]) => { for (const key of keys) values.delete(key); }),
    keys: vi.fn(async () => [...values.keys()]),
    onChange: () => () => {},
  } satisfies StorageBackend;
  setStorageBackend(backend);
  return backend;
}

describe('offline storage contract', () => {
  afterEach(async () => { await clearSavedPages(school); });
  it.each([
    ['wrong owner', (idx: Index) => { idx.owner = '43'; }],
    ['wrong URL', (idx: Index) => { idx.entries[0].url += '?other=1'; }],
    ['wrong index key', (idx: Index) => { idx.entries[0].key += ':other'; }],
    ['wrong hash', (idx: Index) => { idx.entries[0].hash = 'bad'; }],
    ['unowned record', (idx: Index) => { idx.owner = null; }],
  ])('does not disclose the page with %s', async (_title, mutate) => {
    fakeStore();
    await savePage(school, url, init(), '42');
    expect((await loadSavedPage(school, url, '42'))?.doc.querySelector('#marker')?.textContent).toBe('Student A');
    const changed = await index();
    mutate(changed);
    await setItem(indexKey, changed);
    expect(await loadSavedPage(school, url, '42')).toBeNull();
  });

  it.each([
    { url, html: '<p>Changed content</p>' },
    { url: url + '?p=1', html: '<p>Changed address</p>' },
    null,
  ])('does not return a corrupt or missing payload: %j', async (value) => {
    fakeStore();
    await savePage(school, url, init(), '42');
    const saved = await index();
    await setItem(saved.entries[0].key, value);
    expect(await loadSavedPage(school, url, '42')).toBeNull();
  });

  it('does not adopt the pre-v2 unowned index and clears both on request', async () => {
    const backend = fakeStore();
    const legacy = 'offline-pages:123';
    await setItem('old-key', { url, html: '<p>Old data</p>' });
    await setItem(legacy, { owner: null, entries: [{ url, key: 'old-key' }] });
    expect(await loadSavedPage(school, url, '42')).toBeNull();
    await savePage(school, url, init(), '42');
    expect((await index()).entries).toHaveLength(1);
    await clearSavedPages(school);
    expect(await backend.keys()).toEqual([]);
  });

  it('does not abort future cache operations when writing a payload fails', async () => {
    const backend = fakeStore();
    backend.set.mockRejectedValueOnce(new Error('synthetic disk failure'));
    await expect(savePage(school, url, init(), '42')).resolves.toBeUndefined();
    expect(await loadSavedPage(school, url, '42')).toBeNull();
    await savePage(school, url, init('Recovered'), '42');
    expect((await loadSavedPage(school, url, '42'))?.doc.querySelector('#marker')?.textContent).toBe('Recovered');
  });

  it('does not show data after replacing a saved owner even if the new URL is identical', async () => {
    fakeStore();
    await savePage(school, url, init(), '42');
    await savePage(school, url, init('Student B'), '43');
    expect(await loadSavedPage(school, url, '42')).toBeNull();
    expect((await loadSavedPage(school, url, '43'))?.doc.querySelector('#marker')?.textContent).toBe('Student B');
  });

  it.each([[400, false], [401, false], [403, false], [404, false], [429, false], [500, true], [502, true], [503, true]] as const)(
    'distinguishes HTTP %s when deciding whether to show stale data', (status, cacheAllowed) => {
      expect(isUnreachable(new LectioHttpError(status))).toBe(cacheAllowed);
      expect(isUnreachable(new NotLoggedInError())).toBe(false);
    },
  );
});
