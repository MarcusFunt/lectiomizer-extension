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
function mock({ after = link('4321'), before = link('42'), otherOwner = false, lostPost = false, action = url, uploadId = 'DT4321', afterFailure = false,
  homeBody = meta(), homeStatus = 200, uploadStatus = 200, uploadBody = '',
  assignmentPage = page, receiptUrl = url, receiptStatus = 200, postStatus = 200,
  afterUpload = () => {}, afterWrite = () => {} } = {}) {
  let homes = 0;
  let posted = false;
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const href = String(input);
    expect(init).toMatchObject({ cache: 'no-store', redirect: 'manual' });
    if (href === base + 'forside.aspx') return response(href, ++homes > 1 && otherOwner ? meta('10') : homeBody, homeStatus);
    if (href === base + 'dokumentupload.aspx') {
      afterUpload();
      return response(href, uploadBody || JSON.stringify({ serializedId: uploadId }), uploadStatus);
    }
    if (init?.method === 'POST') {
      posted = true;
      afterWrite();
      if (lostPost) throw new TypeError('connection lost');
      return response(href, page(link('4321')), postStatus); // Even a receipt-looking POST response isn't independent evidence.
    }
    if (posted && afterFailure) throw new TypeError('offline');
    return response(posted ? receiptUrl : href, assignmentPage(posted ? after : before, action), posted ? receiptStatus : 200);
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

  it.each([401, 403, 404, 429, 500, 503])('stops before uploading if the live account probe returns %s', async (homeStatus) => {
    const fetcher = mock({ homeStatus });
    await expect(run(fetcher)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(posts(fetcher)).toHaveLength(0);
  });

  it.each([
    ['no student marker', '<p>Unknown</p>'],
    ['login form', '<input type="password">' + meta()],
    ['wrong student', meta('10')],
    ['two student markers', meta() + meta('10')],
    ['different school', meta().replace('/111/', '/112/')],
    ['non-student role', meta().replace('type=elev','type=laerer')],
  ])('does not upload with %s on the home page', async (_label, homeBody) => {
    const fetcher = mock({ homeBody });
    await expect(run(fetcher)).rejects.toThrow();
    expect(posts(fetcher)).toHaveLength(0);
  });

  it.each([401, 403, 413, 429, 500, 503])('does not send the final form after upload HTTP %s', async (uploadStatus) => {
    const fetcher = mock({ uploadStatus });
    await expect(run(fetcher)).rejects.toThrow();
    expect(posts(fetcher).map(([href]) => href)).toEqual([base + 'dokumentupload.aspx']);
  });

  it.each(['null', '{}', '{"serializedId":4321}', '{"serializedId":"DT"}', '<p>Unexpected HTML</p>'])
    ('does not use an invalid upload response: %s', async (uploadBody) => {
      const fetcher = mock({ uploadBody });
      await expect(run(fetcher)).rejects.toThrow();
      expect(posts(fetcher)).toHaveLength(1);
    });

  it.each([
    ['closed assignment', (html: string) => html.replace('id="ElectronicHandInPanel"', 'id="Closed"')],
    ['group assignment', (html: string) => html.replace('</form>', '<table id="groupMembersGV"></table></form>')],
    ['missing ASP.NET form', (html: string) => html.replace('id="aspnetForm"', 'id="otherForm"')],
    ['unknown assignment markup', (html: string) => html.replace('Opgavetitel', 'Other')],
  ])('fails before upload on %s', async (_label, change) => {
    const fetcher = mock({ assignmentPage: (docs, action) => change(page(docs, action)) });
    await expect(run(fetcher)).rejects.toThrow();
    expect(posts(fetcher)).toHaveLength(0);
  });

  it.each([
    ['different assignment', url.replace('123','124'), 200],
    ['different student', url.replace('elevid=9','elevid=10'), 200],
    ['different school', url.replace('/111/','/112/'), 200],
    ['sign in', base + 'login.aspx', 200],
    ['redirect', url, 302],
    ['server error', url, 503],
  ] as const)('does not confirm using a read-back from %s', async (_label, receiptUrl, receiptStatus) => {
    const fetcher = mock({ receiptUrl, receiptStatus });
    const first = await run(fetcher);
    await expect(run(fetcher)).resolves.toEqual({ status: 'unknown' });
    expect(first).toEqual({ status: 'unknown' });
    expect(posts(fetcher)).toHaveLength(2);
  });

  it.each([200, 202, 302, 401, 409, 500])('uses independent read-back evidence, not final POST HTTP %s', async (postStatus) => {
    const fetcher = mock({ postStatus });
    await expect(run(fetcher)).resolves.toMatchObject({ status: 'confirmed' });
    expect(posts(fetcher)).toHaveLength(2);
  });

  it('immediately blocks separate clicks while a hand-in is already underway', async () => {
    const fetcher = mock();
    const first = run(fetcher);
    const second = run(fetcher);
    const settled = await Promise.allSettled([first, second]);
    expect(settled.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(settled.filter(result => result.status === 'rejected')).toHaveLength(1);
    expect(posts(fetcher)).toHaveLength(2);
  });

  it('does not start the final form after the upload is interrupted', async () => {
    const abort = new AbortController();
    const fetcher = mock({ afterUpload: () => abort.abort() });
    await expect(run(fetcher, url, abort.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(posts(fetcher)).toHaveLength(1);
  });

  it('does not repeat a final form after cancellation in flight', async () => {
    const abort = new AbortController();
    const fetcher = mock({ afterWrite: () => abort.abort() });
    await expect(run(fetcher, url, abort.signal)).resolves.toEqual({ status: 'unknown' });
    await expect(run(fetcher)).resolves.toEqual({ status: 'unknown' });
    expect(posts(fetcher)).toHaveLength(2);
  });
});


it('keeps an uncertain hand-in blocked only in the current app instance', async () => {
  vi.resetModules();
  const current = await import('@/features/assignments/submission');
  const fetcher = mock({ afterFailure: true });
  const result = await current.submitAssignmentFile({ href: url, expectedStudent: '9', file, comment: 'note', signal: new AbortController().signal, fetcher });
  expect(result).toEqual({ status: 'unknown' });
  expect(current.submissionNeedsReview(url)).toBe(true);
  await expect(current.submitAssignmentFile({ href: url, expectedStudent: '9', file, comment: 'note', signal: new AbortController().signal, fetcher })).resolves.toEqual({ status: 'unknown' });
  expect(posts(fetcher)).toHaveLength(2);
  vi.resetModules();
  const restarted = await import('@/features/assignments/submission');
  expect(restarted.submissionNeedsReview(url)).toBe(false);
});