// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { StorageBackend } from '@/lib/storage';

const origin = 'https://www.lectio.dk/lectio/111/';
const href = origin + 'ElevAflevering.aspx?elevid=42&exerciseid=123';
const home = origin + 'forside.aspx';
const upload = origin + 'dokumentupload.aspx';
const meta = '<meta name="msapplication-starturl" content="SkemaNy.aspx?type=elev&elevid=42">';
const assignment = meta + '<form id="aspnetForm"><div class="ls-elevaflevering-page"><table class="ls-std-table-inputlist"><tr><th>Opgavetitel</th><td>Report</td></tr></table></div>' +
  '<div id="ElectronicHandInPanel"><textarea name="note"></textarea><input type="hidden" name="chooser$selectedDocumentId"></div></form>';
const response = (url: string, value: string) => Object.defineProperty(new Response(value), 'url', { value: url });
const owner = { school: '111', student: '42' };

function disk() {
  const values = new Map<string, unknown>();
  const backend = {
    get: async (key: string) => structuredClone(values.get(key)),
    set: vi.fn(async (key: string, value: unknown) => { values.set(key, structuredClone(value)); }),
    remove: async (keys: string[]) => { for (const key of keys) values.delete(key); },
    keys: async () => [...values.keys()],
    onChange: () => () => {},
  } satisfies StorageBackend;
  return { values, backend };
}
async function restart(backend: StorageBackend) {
  vi.resetModules();
  const storage = await import('@/lib/storage');
  storage.setStorageBackend(backend);
  storage.enableAccountIsolation();
  const auth = await import('@/lib/lectio/device-account');
  const net = await import('@/lib/lectio/client');
  net.setTransport(net.extensionTransport);
  return { auth, submission: await import('@/features/assignments/submission') };
}
const fetcher = () => vi.fn(async (input: URL | RequestInfo, _init?: RequestInit) => {
  const url = String(input);
  return response(url, url === upload ? '{"serializedId":"DT4321"}' : url === home ? meta : assignment);
});
const args = (fetch: ReturnType<typeof fetcher>) => ({
  href, expectedStudent: owner.student, file: new File(['synthetic data'], 'private-name.pdf'),
  comment: 'private comment', signal: new AbortController().signal, fetcher: fetch,
});
const writes = (fetch: ReturnType<typeof fetcher>) => fetch.mock.calls.filter(([, init]) => init?.method === 'POST').map(([input]) => input);

describe('restart-safe hand-in journal', () => {
  it('does not send the final form if the write-ahead record cannot be stored', async () => {
    const data = disk();
    const app = await restart(data.backend);
    await app.auth.bindOwner(owner, true);
    data.backend.set.mockRejectedValueOnce(new Error('synthetic disk failure'));
    const network = fetcher();
    await expect(app.submission.submitAssignmentFile(args(network))).rejects.toThrow('synthetic disk failure');
    expect(writes(network)).toEqual([upload]);
    expect([...data.values.keys()].some(key => key.includes('pending-hand-in'))).toBe(false);
  });

  it('stores no file metadata or comment, and a fresh runtime will not resend', async () => {
    const data = disk();
    const app = await restart(data.backend);
    await app.auth.bindOwner(owner, true);
    const network = fetcher();
    await expect(app.submission.submitAssignmentFile(args(network))).resolves.toEqual({ status: 'unknown' });
    expect(writes(network)).toEqual([upload, href]);
    const [journal] = [...data.values.entries()].filter(([key]) => key.includes('pending-hand-in'));
    expect(journal[0]).toBe('account:v1:111:42:pending-hand-in:v1:123');
    expect(journal[1]).toEqual({ documentId: '4321', startedAt: expect.any(Number) });
    expect(JSON.stringify([...data.values])).not.toContain('private');
    const restarted = await restart(data.backend);
    expect(await restarted.submission.restoreSubmissionReview(href)).toBe(true);
    const fresh = fetcher();
    await expect(restarted.submission.submitAssignmentFile(args(fresh))).resolves.toEqual({ status: 'unknown' });
    expect(fresh).not.toHaveBeenCalled();
  });

  it('does not expose a pending hand-in to another student', async () => {
    const data = disk();
    const app = await restart(data.backend);
    await app.auth.bindOwner(owner, true);
    const network = fetcher();
    await app.submission.submitAssignmentFile(args(network));
    const restarted = await restart(data.backend);
    await expect(restarted.submission.restoreSubmissionReview(href.replace('elevid=42', 'elevid=43'))).rejects.toThrow();
    expect(await restarted.submission.restoreSubmissionReview(href.replace('exerciseid=123','exerciseid=124'))).toBe(false);
  });
});
