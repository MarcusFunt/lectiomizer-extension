// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ page: vi.fn(), saved: vi.fn(), save: vi.fn(), post: vi.fn(), activate: vi.fn() }));
vi.mock('@/lib/settings', () => ({ useSettings: () => ({ settings: { school: { id: '123' } } }) }));
vi.mock('@/lib/lectio/client', async original => ({
  ...await original<typeof import('@/lib/lectio/client')>(),
  getPage: mocks.page, postback: mocks.post, activate: mocks.activate,
}));
vi.mock('@/lib/lectio/offline', async original => ({
  ...await original<typeof import('@/lib/lectio/offline')>(),
  loadSavedPage: mocks.saved, savePage: mocks.save,
}));

import { LectioHttpError, NotLoggedInError, parseDocument } from '@/lib/lectio/client';
import { queryClient, useLectioPage, useLectioAction, type Loaded } from '@/lib/lectio/query';

const path = 'OpgaverElev.aspx';
const url = 'https://www.lectio.dk/lectio/123/' + path;
const session = ['session', '123'];
const make = (text: string, owner?: string) => parseDocument(
  (owner ? '<meta name="msapplication-starturl" content="SkemaNy.aspx?type=elev&elevid=' + owner + '">' : '') + '<p>' + text + '</p>', url,
);
const reader = (doc: Document) => doc.querySelector('p')?.textContent ?? '';
const key = ['lectio', url, reader.name];

describe('Lectio page and session integration', () => {
  let el: HTMLDivElement;
  let root: Root;
  const wait = (fn: () => void) => act(async () => { await vi.waitFor(fn); });
  async function mount(child: React.ReactNode) {
    await act(async () => root.render(<QueryClientProvider client={queryClient}>{child}</QueryClientProvider>));
  }
  function Screen() {
    const { data, error } = useLectioPage(path, reader, { retry: false });
    return <p>{error ? 'not shown' : data ? (data.offline ? 'cached: ' : 'live: ') + data.data : 'loading'}</p>;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    for (const mock of Object.values(mocks)) mock.mockReset();
    mocks.saved.mockResolvedValue(null);
    queryClient.setQueryData(session, '42');
    el = document.createElement('div');
    document.body.append(el);
    root = createRoot(el);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    el.remove();
    queryClient.clear();
    vi.unstubAllGlobals();
  });

  it('only writes an offline copy for a page with the verified owner', async () => {
    const doc = make('today', '42');
    mocks.page.mockResolvedValue(doc);
    await mount(<Screen />);
    await wait(() => expect(el.textContent).toBe('live: today'));
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith('123', url, doc, '42');
  });

  it('uses a matching cached copy for a temporary outage and marks it as stale', async () => {
    mocks.page.mockRejectedValue(new LectioHttpError(503));
    mocks.saved.mockResolvedValue({ doc: make('yesterday', '42'), savedAt: 123 });
    await mount(<Screen />);
    await wait(() => expect(el.textContent).toBe('cached: yesterday'));
    expect(mocks.saved).toHaveBeenCalledExactlyOnceWith('123', url, '42');
    expect(queryClient.getQueryData<Loaded<string>>(key)?.offline).toEqual({ savedAt: 123 });
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it.each([
    ['expired login', new NotLoggedInError()],
    ['access denied', new LectioHttpError(403)],
    ['not found', new LectioHttpError(404)],
    ['invalid markup', new Error('Unexpected markup')],
  ])('does not silently show stale data on %s', async (_title, error) => {
    mocks.page.mockRejectedValue(error);
    mocks.saved.mockResolvedValue({ doc: make('do not show', '42'), savedAt: 123 });
    await mount(<Screen />);
    await wait(() => expect(el.textContent).toBe('not shown'));
    expect(mocks.saved).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('does not cache an otherwise readable page without an account marker', async () => {
    mocks.page.mockResolvedValue(make('live data'));
    await mount(<Screen />);
    await wait(() => expect(el.textContent).toBe('live: live data'));
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('does not display a valid-looking page belonging to a different student', async () => {
    mocks.page.mockResolvedValue(make('other student', '43'));
    await mount(<Screen />);
    await wait(() => expect(el.textContent).toBe('not shown'));
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it.each(['different student', 'signed out', 'verification pending'] as const)(
    'discards a late response from the old session when %s', async (transition) => {
      const delayed = Promise.withResolvers<Document>();
      mocks.page.mockReturnValue(delayed.promise);
      await mount(<Screen />);
      await wait(() => expect(mocks.page).toHaveBeenCalledTimes(1));
      let pending: ReturnType<typeof Promise.withResolvers<string>> | undefined;
      if (transition === 'different student') queryClient.setQueryData(session, '43');
      else if (transition === 'signed out') queryClient.removeQueries({ queryKey: session });
      else {
        pending = Promise.withResolvers<string>();
        const pendingVerification = pending;
        void queryClient.fetchQuery({ queryKey: session, staleTime: 0, queryFn: () => pendingVerification.promise });
      }
      try {
        await act(async () => delayed.resolve(make('late private data', '42')));
        await wait(() => expect(el.textContent).toBe('not shown'));
        expect(mocks.save).not.toHaveBeenCalled();
      } finally {
        pending?.resolve('42');
      }
    },
  );

  it('refuses to write from a cached form, through either action entry point', async () => {
    const doc = make('cached data', '42');
    let mutate!: ReturnType<typeof useLectioAction<string>>['mutateAsync'];
    function Action() {
      mutate = useLectioAction({ doc, data: 'cached data', url, offline: { savedAt: 12 } }, reader).mutateAsync;
      return null;
    }
    await mount(<Action />);
    await act(async () => {
      await expect(mutate({ target: 'save' })).rejects.toThrow();
      await expect(mutate({ element: doc.createElement('button') })).rejects.toThrow();
    });
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.activate).not.toHaveBeenCalled();
  });
});
