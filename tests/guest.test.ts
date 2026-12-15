// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { canReadGuest, launchGuest, readGuest, type GuestBrowser } from '@/lib/guest';

const page = (student?: string) => student ? '<meta name="msapplication-starturl" content="SkemaNy.aspx?type=elev&elevid=' + student + '">' : '<p>No student</p>';
const home = 'https://www.lectio.dk/lectio/123/forside.aspx';
function html(body: string, url = home) {
  const result = new Response(body, { headers: { 'content-type': 'text/html' } });
  Object.defineProperty(result, 'url', { value: url });
  return result;
}

describe('guest context boundary', () => {
  it('requires both a split incognito extension and an incognito tab', () => {
    expect(canReadGuest({ split: true, incognitoProcess: true, incognitoTab: true })).toBe(true);
    for (const [split, incognitoProcess, incognitoTab] of [[false, true, true], [true, false, true], [true, true, false]]) {
      expect(canReadGuest({ split, incognitoProcess, incognitoTab })).toBe(false);
    }
  });

  it('never falls back to opening a normal tab if Chrome disallows private access', async () => {
    const browser: GuestBrowser = {
      runtime: { getManifest: () => ({ incognito: 'split' }), getURL: (p) => 'chrome-extension://fake/' + p },
      extension: { isAllowedIncognitoAccess: async () => false },
      windows: { create: vi.fn().mockResolvedValue({ incognito: true }) },
    };
    expect(await launchGuest(browser)).toBe('permission');
    expect(browser.windows!.create).not.toHaveBeenCalled();
    browser.extension!.isAllowedIncognitoAccess = async () => true;
    expect(await launchGuest(browser)).toBe('opened');
    expect(browser.windows!.create).toHaveBeenCalledExactlyOnceWith({ incognito: true, url: 'chrome-extension://fake/guest.html', focused: true });
    vi.mocked(browser.windows!.create).mockResolvedValueOnce(null);
    expect(await launchGuest(browser)).toBe('opened');
  });

  it('fails closed if a browser returns a non-private window', async () => {
    const create = vi.fn().mockResolvedValue({ incognito: false });
    expect(await launchGuest({
      runtime: { getManifest: () => ({ incognito: 'split' }), getURL: (p) => 'chrome-extension://fake/' + p },
      extension: { isAllowedIncognitoAccess: async () => true },
      windows: { create },
    })).toBe('failed');
  });
});

describe('guest data reads', () => {
  it('uses only fixed read operations, with no disk cache or forwarded redirects', async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValueOnce(html(page('42'))).mockResolvedValueOnce(html(page('42') + '<table id="x_LektieOverblikGV"></table>', home.replace('forside.aspx', 'material_lektieoversigt.aspx'))).mockResolvedValueOnce(html(page('42')));
    const c = new AbortController();
    await expect(readGuest('123', 'homework', undefined, c.signal, fetcher)).resolves.toMatchObject({ owner: '42', rows: [] });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([home, home.replace('forside.aspx', 'material_lektieoversigt.aspx'), home]);
    for (const [, request] of fetcher.mock.calls) expect(request).toMatchObject({ method: 'GET', cache: 'no-store', credentials: 'include', redirect: 'manual', referrerPolicy: 'no-referrer', signal: c.signal });
  });

  it('drops the entire result if the account changes before disclosure', async () => {
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValueOnce(html(page('42'))).mockResolvedValueOnce(html(page('42') + '<table id="x_LektieOverblikGV"></table>', home.replace('forside.aspx', 'material_lektieoversigt.aspx'))).mockResolvedValueOnce(html(page('99')));
    await expect(readGuest('123', 'homework', '42', new AbortController().signal, fetcher)).rejects.toThrow('konto');
  });

  it('does not request private data if the student cannot be verified', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(html(page()));
    await expect(readGuest('123', 'homework', undefined, new AbortController().signal, fetcher)).rejects.toThrow('konto');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('rejects a page from outside the precise expected path', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(html(page('42'), home.replace('/123/', '/124/')));
    await expect(readGuest('123', 'homework', undefined, new AbortController().signal, fetcher)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
