// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';


const base = 'https://www.lectio.dk/lectio/111/';
const url = base + 'ElevAflevering.aspx?elevid=9&exerciseid=123';
const meta = (student = '9') => '<meta name="msapplication-starturl" content="/lectio/111/SkemaNy.aspx?type=elev&elevid=' + student + '">';
const link = (id: string) => '<a href="' + base + 'dokumenthent.aspx?documentid=' + id + '">report.pdf</a>';
const page = (docs = '', action = url) => meta() + '<form id="aspnetForm" action="' + action.replaceAll('&','&amp;') + '"><input name="__VIEWSTATE" value="fresh">' +
  '<div class="ls-elevaflevering-page"><table class="ls-std-table-inputlist"><tr><th>Opgavetitel</th><td>Report</td></tr></table></div>' +
  '<div id="ElectronicHandInPanel"><textarea name="note"></textarea><input type="hidden" name="chooser$selectedDocumentId"></div>' +
  '<table id="RecipientGV"><tr><th>Tidspunkt</th><th>Bruger</th><th>Dokument</th></tr>' +
  (docs ? '<tr><td>15/12-2026 10:00</td><td>Test</td><td>' + docs + '</td></tr>' : '') + '</table></form>';
const response = (href: string, body: string, status = 200) =>
  Object.defineProperty(new Response(body, { status }), 'url', { value: href });
function mock({ after = link('4321'), before = link('42'), otherOwner = false, lostPost = false, action = url, uploadId = 'DT4321', afterFailure = false } = {}) {
  let homes = 0;
  let posted = false;
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const href = String(input);
    expect(init).toMatchObject({ cache: 'no-store', redirect: 'manual' });
    if (href === base + 'forside.aspx') return response(href, meta(++homes > 1 && otherOwner ? '10' : '9'));
    if (href === base + 'dokumentupload.aspx') return response(href, JSON.stringify({ serializedId: uploadId }));
    if (init?.method === 'POST') {
      posted = true;
      if (lostPost) throw new TypeError('connection lost');
      return response(href, page(link('4321'))); // Even a receipt-looking POST response isn't independent evidence.
    }
    if (posted && afterFailure) throw new TypeError('offline');
    return response(href, page(posted ? after : before, action));
  });
}
const file = new File(['report'], 'report.pdf', { type: 'application/pdf' });
const run = async (fetcher: ReturnType<typeof mock>, href = url, signal = new AbortController().signal) =>
  (await import('@/features/assignments/submission')).submitAssignmentFile({ href, expectedStudent: '9', file, comment: 'note', signal, fetcher });
const posts = (fetcher: ReturnType<typeof mock>) => fetcher.mock.calls.filter(([, init]) => init?.method === 'POST');

describe('verified single-file hand-in', () => {
  beforeEach(() => vi.resetModules());
  it('uses the fresh form, posts once and returns the exact document from an independent GET', async () => {
    const fetcher = mock();
    await expect(run(fetcher)).resolves.toMatchObject({ status: 'confirmed', receipt: { href: base + 'dokumenthent.aspx?documentid=4321' } });
    expect(posts(fetcher)).toHaveLength(2);
    const fields = posts(fetcher)[1][1]!.body as URLSearchParams;
    expect(fields.get('__VIEWSTATE')).toBe('fresh');
    expect(fields.get('chooser$selectedDocumentId')).toBe('{"serializedId":"DT4321"}');
    expect(fields.get('note')).toBe('note');
  });
  it('recovers a lost POST response without replaying the POST', async () => {
    const fetcher = mock({ lostPost: true });
    await expect(run(fetcher)).resolves.toMatchObject({ status: 'confirmed' });
    expect(posts(fetcher)).toHaveLength(2);
  });
  it('does not trust an older same-name file, a foreign download, or a redirect', async () => {
    for (const after of [link('42'), link('4321').replace('www.lectio.dk','example.com'), '']) {
      vi.resetModules();
      const fetcher = mock({ after });
      await expect(run(fetcher)).resolves.toMatchObject({ status: 'unknown' });
      expect(posts(fetcher)).toHaveLength(2);
    }
  });
  it('returns unknown when the verification read cannot complete', async () => {
    const fetcher = mock({ afterFailure: true });
    await expect(run(fetcher)).resolves.toMatchObject({ status: 'unknown' });
    expect(posts(fetcher)).toHaveLength(2);
  });
  it('does not post the assignment if the authenticated student changes after upload', async () => {
    const fetcher = mock({ otherOwner: true });
    await expect(run(fetcher)).rejects.toThrow();
    expect(posts(fetcher)).toHaveLength(1);
  });
  it('never sends a write to an unexpected assignment, with preexisting evidence, or while cancelled', async () => {
    const wrong = mock({ action: url.replace('123','124') });
    await expect(run(wrong)).rejects.toThrow();
    expect(posts(wrong)).toHaveLength(0);
    const old = mock({ before: link('4321') });
    await expect(run(old)).rejects.toThrow();
    expect(posts(old)).toHaveLength(1);
    const cancelled = mock();
    await expect(run(cancelled, url, AbortSignal.abort())).rejects.toThrow();
    expect(cancelled).not.toHaveBeenCalled();
  });
  it('stops waiting on a cancelled request even when the transport keeps its cookie exchange alive', async () => {
    const controller = new AbortController();
    const started = Promise.withResolvers<void>();
    const fetcher = vi.fn((_input: string | URL | Request, _init?: RequestInit) => {
      started.resolve();
      return new Promise<Response>(() => {});
    });
    const result = run(fetcher, url, controller.signal);
    await started.promise;
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not post a malformed uploader result', async () => {
    const fetcher = mock({ uploadId: 'not-an-id' });
    await expect(run(fetcher)).rejects.toThrow();
    expect(posts(fetcher)).toHaveLength(1);
  });
});
