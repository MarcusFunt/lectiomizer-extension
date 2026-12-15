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

describe('guest rejection and partition contract', () => {
  const request = () => new AbortController().signal;
  const homework = home.replace('forside.aspx', 'material_lektieoversigt.aspx');
  const valid = () => html(page('42') + '<table id="x_LektieOverblikGV"></table>', homework);

  it.each(['', 'abc', '12 3', '1234567', '123/124', '123?foo=1'])('makes no request for an invalid school value %j', async (school) => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(readGuest(school, 'schedule', undefined, request(), fetcher)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([302, 401, 403, 404, 429, 500, 503])('stops cleanly on latest home HTTP %s', async (status) => {
    const reply = new Response(page('42'), { status });
    Object.defineProperty(reply, 'url', { value: home });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply);
    await expect(readGuest('123', 'homework', undefined, request(), fetcher)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['missing account marker', '<p>Unknown owner</p>'],
    ['different student', page('43')],
    ['wrong role', page('42').replace('type=elev','type=laerer')],
    ['wrong school', page('42').replace('SkemaNy.aspx','/lectio/124/SkemaNy.aspx')],
  ])('does not disclose homework when the data page has %s', async (_title, body) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(html(page('42')))
      .mockResolvedValueOnce(html(body + '<table id="x_LektieOverblikGV"></table>', homework));
    await expect(readGuest('123', 'homework', '42', request(), fetcher)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('distinguishes a missing homework table from a verified empty list', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(html(page('42')))
      .mockResolvedValueOnce(html(page('42'), homework))
      .mockResolvedValueOnce(html(page('42')));
    await expect(readGuest('123', 'homework', '42', request(), fetcher)).rejects.toThrow();
    fetcher.mockReset().mockResolvedValueOnce(html(page('42'))).mockResolvedValueOnce(valid()).mockResolvedValueOnce(html(page('42')));
    await expect(readGuest('123', 'homework', '42', request(), fetcher)).resolves.toEqual({ owner: '42', rows: [] });
  });

  it('does not fetch an assignment after a verified previous guest no longer matches', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(html(page('43')));
    await expect(readGuest('123', 'assignments', '42', request(), fetcher)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('discards a response delivered after the guest is cleared', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(html(page('42'))).mockImplementationOnce(async () => {
      controller.abort();
      return valid();
    });
    await expect(readGuest('123', 'homework', '42', controller.signal, fetcher)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

it('stops guest reads at the home page if two student markers disagree', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(html(page('42') + page('43')));
  await expect(readGuest('123', 'homework', undefined, new AbortController().signal, fetcher)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
