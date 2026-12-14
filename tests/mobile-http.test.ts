import { describe, expect, it, vi } from 'vitest';
import { base64ToBytes, bytesToBase64, createAppFetch, encodeBody, strictUrl, toResponse } from '@/mobile/http';

const text = (base64: string) => new TextDecoder().decode(base64ToBytes(base64));
const base64 = (value: string) => bytesToBase64(new TextEncoder().encode(value));

describe('base64', () => {
  it('round-trips bytes, also more than one chunk of them', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 256);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it('reads Android\'s base64, which is broken into lines', () => {
    expect(text('aGVq\nIG1l\r\nZCBkaWc=\n')).toBe('hej med dig');
  });
});

describe('strictUrl', () => {
  it('leaves an ordinary Lectio address alone, without its fragment', () => {
    expect(strictUrl('https://www.lectio.dk/lectio/123/SkemaNy.aspx?week=482026&type=elev#top')).toBe('https://www.lectio.dk/lectio/123/SkemaNy.aspx?week=482026&type=elev');
  });

  it('escapes what iOS turns down, and keeps escapes that are there', () => {
    expect(strictUrl('https://www.lectio.dk/lectio/123/x.aspx?a=1|2&b=[3]&c={4}&d=æ')).toBe('https://www.lectio.dk/lectio/123/x.aspx?a=1%7C2&b=%5B3%5D&c=%7B4%7D&d=%C3%A6');
  });
});

describe('encodeBody', () => {
  it('sends nothing without a body', async () => {
    expect(await encodeBody(undefined, null)).toEqual({});
    expect(await encodeBody(null, null)).toEqual({});
  });

  it('sends a postback as the text a browser would', async () => {
    const body = new URLSearchParams([['__EVENTTARGET', 'm$Content$gem'], ['tekst', 'blå bær & æbler']]);
    expect(await encodeBody(body, null)).toEqual({
      data: '__EVENTTARGET=m%24Content%24gem&tekst=bl%C3%A5+b%C3%A6r+%26+%C3%A6bler',
      contentType: 'application/x-www-form-urlencoded;charset=UTF-8',
    });
  });

  it('keeps the caller\'s content type for text', async () => {
    expect(await encodeBody('{"a":1}', 'application/json')).toEqual({ data: '{"a":1}', contentType: 'application/json' });
    expect(await encodeBody('hej', null)).toEqual({ data: 'hej', contentType: 'text/plain;charset=UTF-8' });
  });

  it('writes a form with a file as the multipart bytes a browser would send', async () => {
    const form = new FormData();
    form.append('m$Content$felt', 'værdi');
    form.append('file', new File([new Uint8Array([0, 255, 10, 13])], 'Æblegrød på dansk.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    // A type without the boundary is no use: the one the form was written with wins.
    const sent = await encodeBody(form, 'multipart/form-data');
    expect(sent.dataType).toBe('file');
    const boundary = /^multipart\/form-data; boundary=(.+)$/.exec(sent.contentType!)?.[1];
    expect(boundary).toBeTruthy();
    const bytes = base64ToBytes(sent.data!);
    const written = new TextDecoder().decode(bytes);
    expect(written.startsWith(`--${boundary}\r\n`)).toBe(true);
    expect(written.trimEnd().endsWith(`--${boundary}--`)).toBe(true);
    expect(written).toContain('name="m$Content$felt"\r\n\r\nværdi\r\n');
    expect(written).toContain('filename="Æblegrød på dansk.docx"');
    // …and the server reads the same form back, file bytes included.
    const read = await new Response(bytes, { headers: { 'content-type': sent.contentType! } }).formData();
    expect(read.get('m$Content$felt')).toBe('værdi');
    const file = read.get('file') as File;
    expect(file.name).toBe('Æblegrød på dansk.docx');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([0, 255, 10, 13]));
  });

  it('sends bytes as bytes, with a type so the phone sends them at all', async () => {
    expect(await encodeBody(new Uint8Array([1, 2, 3]), null)).toEqual({ data: 'AQID', dataType: 'file', contentType: 'application/octet-stream' });
    expect(await encodeBody(new Blob(['abc'], { type: 'image/png' }), null)).toEqual({ data: 'YWJj', dataType: 'file', contentType: 'image/png' });
  });

  it('sends JSON bytes as text (Android writes a JSON body as it is given)', async () => {
    expect(await encodeBody(new Blob(['{"å":1}'], { type: 'application/json' }), null)).toEqual({ data: '{"å":1}', contentType: 'application/json' });
  });
});

describe('toResponse', () => {
  const lectio = 'https://www.lectio.dk/lectio/123/forside.aspx';

  it('hands on a page with the address it ended on', async () => {
    const response = toResponse({ status: 200, url: 'https://www.lectio.dk/lectio/123/login.aspx?prevurl=forside.aspx', headers: { 'content-type': 'text/html; charset=utf-8' }, data: base64('<p>Blå bær</p>') }, lectio);
    expect(response.url).toBe('https://www.lectio.dk/lectio/123/login.aspx?prevurl=forside.aspx');
    expect(response.redirected).toBe(true);
    expect(response.status).toBe(200);
    expect(response.type).not.toBe('opaqueredirect');
    expect(await response.text()).toBe('<p>Blå bær</p>');
  });

  it('falls back to the asked address and keeps a file\'s bytes', async () => {
    const bytes = new Uint8Array([0, 200, 255, 13, 10]);
    const response = toResponse({ status: 200, url: '', headers: { 'Content-Type': 'application/octet-stream' }, data: bytesToBase64(bytes) }, lectio);
    expect(response.url).toBe(lectio);
    expect(response.redirected).toBe(false);
    expect(new Uint8Array(await (await response.blob()).arrayBuffer())).toEqual(bytes);
  });

  it('turns JSON the phone already parsed back into text', async () => {
    const response = toResponse({ status: 200, url: lectio, headers: { 'content-type': 'application/json; charset=utf-8' }, data: { serializedId: 'DT123' } }, lectio);
    expect(JSON.parse(await response.text())).toEqual({ serializedId: 'DT123' });
  });

  it('reads Android\'s error bodies as the text they are', async () => {
    const response = toResponse({ status: 500, url: lectio, headers: { 'content-type': 'text/html' }, data: 'Serverfejl', error: true } as never, lectio);
    expect(response.status).toBe(500);
    expect(await response.text()).toBe('Serverfejl');
  });

  it('keeps a redirect that was not followed, with where it points', () => {
    const response = toResponse({ status: 302, url: lectio, headers: { location: '/lectio/123/login.aspx' }, data: '' }, lectio);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/lectio/123/login.aspx');
  });

  it('drops headers about the bytes on the wire and ones that are not headers', async () => {
    const response = toResponse({ status: 200, url: lectio, headers: { 'Content-Encoding': 'gzip', 'content-length': '12', null: 'HTTP/1.1 200 OK', 'x ok': '1', etag: 'abc' } as never, data: base64('ok') }, lectio);
    expect(response.headers.get('content-encoding')).toBeNull();
    expect(response.headers.get('content-length')).toBeNull();
    expect(response.headers.get('etag')).toBe('abc');
    expect(await response.text()).toBe('ok');
  });

  it('has no body where a response cannot have one', async () => {
    expect(await toResponse({ status: 204, url: lectio, headers: {}, data: '' }, lectio).text()).toBe('');
    expect(await toResponse({ status: 200, url: lectio, headers: {}, data: null }, lectio).text()).toBe('');
  });

  it('fails like a network error on something that is not an answer', () => {
    expect(() => toResponse({ status: 0, url: lectio, headers: {}, data: '' }, lectio)).toThrow(TypeError);
  });
});

describe('createAppFetch', () => {
  const ok = () => new Response('ok');
  const setup = () => {
    const native = vi.fn(async () => ok());
    const web = vi.fn(async () => ok());
    const lectio = vi.fn(async () => ok());
    return { native, web, lectio, http: createAppFetch({ native, web, lectio, origin: 'https://localhost' }) };
  };
  const stream = { headers: { Accept: 'text/event-stream' } };

  it('leaves the app\'s own files and the dev server\'s fixtures to the web view', async () => {
    const { http, web, native } = setup();
    await http('/__ibog?url=x');
    await http('https://localhost/assets/a.js');
    await http('blob:https://localhost/1');
    expect(web).toHaveBeenCalledTimes(3);
    expect(native).not.toHaveBeenCalled();
  });

  it('sends other sites through native HTTP', async () => {
    const { http, web, native } = setup();
    await http('https://www.studienet.dk/api/content/s?q=x', { headers: { accept: 'application/json' } });
    expect(native).toHaveBeenCalledTimes(1);
    expect(String((native.mock.calls[0] as unknown[])[0])).toBe('https://www.studienet.dk/api/content/s?q=x');
    expect(web).not.toHaveBeenCalled();
  });

  it('sends anything for Lectio through the session gate', async () => {
    const { http, lectio, native, web } = setup();
    await http('https://www.lectio.dk/lectio/login_list.aspx?showall=1', { credentials: 'omit' });
    expect(lectio).toHaveBeenCalledWith('https://www.lectio.dk/lectio/login_list.aspx?showall=1', { credentials: 'omit' });
    expect(native).not.toHaveBeenCalled();
    expect(web).not.toHaveBeenCalled();
  });

  it('streams through the web view where the site allows it', async () => {
    const { http, web, native } = setup();
    await http('https://api.openai.com/v1/responses', { method: 'POST', ...stream });
    await http('https://api.openai.com/v1/responses', { method: 'POST', ...stream });
    expect(web).toHaveBeenCalledTimes(2);
    expect(native).not.toHaveBeenCalled();
  });

  it('falls back for safe reads where the web view is turned away, and remembers it', async () => {
    const { http, web, native } = setup();
    web.mockRejectedValue(new TypeError('Failed to fetch'));
    await http('https://llm.example/v1/chat/completions', { method: 'GET', ...stream });
    await http('https://llm.example/v1/chat/completions', { method: 'GET', ...stream });
    expect(web).toHaveBeenCalledTimes(1);
    expect(native).toHaveBeenCalledTimes(2);
    expect((native.mock.calls[0] as unknown[])[2]).toEqual({ timeout: 300_000 });
  });

  it('never retries a streaming write in native HTTP after an ambiguous browser failure', async () => {
    const { http, web, native } = setup();
    web.mockRejectedValueOnce(new TypeError('Response lost'));
    await expect(http('https://llm.example/v1/chat/completions', { method: 'POST', ...stream })).rejects.toThrow('Response lost');
    expect(web).toHaveBeenCalledTimes(1);
    expect(native).not.toHaveBeenCalled();
  });

  it('does not send a request twice once streaming is known to work there', async () => {
    const { http, web, native } = setup();
    await http('https://api.openai.com/v1/responses', stream);
    web.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(http('https://api.openai.com/v1/responses', stream)).rejects.toThrow('Failed to fetch');
    expect(native).not.toHaveBeenCalled();
  });

  it('does not go on natively after the student stopped the answer', async () => {
    const { http, web, native } = setup();
    const stop = new AbortController();
    web.mockImplementationOnce(async () => {
      stop.abort();
      throw new DOMException('Stoppet', 'AbortError');
    });
    await expect(http('https://api.openai.com/v1/responses', { ...stream, signal: stop.signal })).rejects.toThrow('Stoppet');
    expect(native).not.toHaveBeenCalled();
  });

  it('tries the web view again when neither way got through (offline)', async () => {
    const { http, web, native } = setup();
    web.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    native.mockRejectedValueOnce(new TypeError('Ingen forbindelse'));
    await expect(http('https://api.openai.com/v1/responses', stream)).rejects.toThrow('Ingen forbindelse');
    await http('https://api.openai.com/v1/responses', stream);
    expect(web).toHaveBeenCalledTimes(2);
  });
});
