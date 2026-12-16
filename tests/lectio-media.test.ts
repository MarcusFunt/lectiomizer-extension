// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferLectioImages, loadLectioImages, withoutBlobSrc } from '@/components/lectio-media';
import { sanitize } from '@/components/RichText';
import { toLectioHtml } from '@/features/lesson/feedback-html';
import { extensionTransport, fixtureTransport, lectioFetch, parseDocument, setTransport } from '@/lib/lectio/client';
import { cachedPhotoUrl, clearPhotoCache } from '@/lib/photo-cache';

const base = 'https://www.lectio.dk/lectio/123/';
const home = base + 'forside.aspx';
const photo = base + 'GetImage.aspx?pictureid=1';
const other = 'https://example.org/other.png';

describe('Lectio pictures in the extension', () => {
  beforeEach(() => {
    setTransport(extensionTransport);
    vi.stubGlobal('caches', undefined);
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = vi.fn(() => 'blob:picture');
      static override revokeObjectURL = vi.fn();
    });
  });
  afterEach(async () => {
    setTransport(fixtureTransport);
    await clearPhotoCache();
    vi.unstubAllGlobals();
  });

  it('defers inline images until the page request finishes and keeps the address for saving', async () => {
    const headers = Promise.withResolvers<Response>();
    const http = vi.fn(async () => new Response('picture')).mockReturnValueOnce(headers.promise);
    vi.stubGlobal('fetch', http);
    const page = lectioFetch(home);
    const doc = parseDocument(`<p><img src="${photo}"><img src="${other}"></p>`, home);
    const html = deferLectioImages(sanitize(doc.body));
    const root = document.createElement('div');
    root.innerHTML = html;
    const [image, external] = root.querySelectorAll('img');
    expect(image.hasAttribute('src')).toBe(false);
    expect(external.src).toBe(other);
    const cleanup = loadLectioImages(root);
    await vi.waitFor(() => expect(http).toHaveBeenCalledTimes(1));
    headers.resolve(new Response('page'));
    await page;
    await vi.waitFor(() => expect(image.src).toBe('blob:picture'));
    expect(http).toHaveBeenLastCalledWith(photo, expect.objectContaining({ credentials: 'include' }));
    expect(withoutBlobSrc(root.innerHTML)).toBe(html);
    expect(toLectioHtml(root.innerHTML)).toContain('src="/lectio/123/GetImage.aspx?pictureid=1"');
    cleanup();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:picture');
    expect(image.hasAttribute('src')).toBe(false);
    const resume = loadLectioImages(root);
    await vi.waitFor(() => expect(image.src).toBe('blob:picture'));
    resume();
  });

  it('downloads avatars through the client even without Cache Storage', async () => {
    const http = vi.fn(async () => new Response('picture', { headers: { 'content-type': 'image/png' } }));
    vi.stubGlobal('fetch', http);
    expect(await cachedPhotoUrl(photo)).toBe('blob:picture');
    expect(http).toHaveBeenCalledWith(photo, expect.objectContaining({ credentials: 'include' }));
  });
});
