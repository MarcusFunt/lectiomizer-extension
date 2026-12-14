// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extensionTransport, lectioFetch, parseDocument, postback, setLectioHttp, setTransport } from '@/lib/lectio/client';

const home = 'https://www.lectio.dk/lectio/123/forside.aspx';

afterEach(() => {
  setLectioHttp(fetch);
  setTransport(extensionTransport);
});

describe('Lectio request boundary', () => {
  it('only sends credentials to a configured HTTPS Lectio origin', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response('ok'));
    setLectioHttp(transport);
    await expect(lectioFetch('https://outside.example/')).rejects.toThrow();
    await expect(lectioFetch('http://www.lectio.dk/')).rejects.toThrow();
    await expect(lectioFetch('https://www.lectio.dk:8443/')).rejects.toThrow();
    await expect(lectioFetch('https://user@www.lectio.dk/')).rejects.toThrow();
    expect(transport).not.toHaveBeenCalled();
    await lectioFetch(home);
    expect(transport).toHaveBeenCalledExactlyOnceWith(home, { credentials: 'include' });
  });

  it('refuses to submit the current school form to another origin or another school', async () => {
    const request = vi.fn().mockResolvedValue({ url: home, status: 200, html: '<p>OK</p>' });
    setTransport({ request });
    for (const action of ['https://outside.example/submit', '/lectio/987/forside.aspx']) {
      const doc = parseDocument('<form id="aspnetForm" action="' + action + '"></form>', home);
      await expect(postback(doc, {})).rejects.toThrow();
    }
    expect(request).not.toHaveBeenCalled();
    await postback(parseDocument('<form id="aspnetForm" action="./forside.aspx"></form>', home), {});
    expect(request).toHaveBeenCalledTimes(1);
  });
});