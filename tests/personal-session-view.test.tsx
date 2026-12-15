// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@/lib/settings', () => ({ useSettings: () => ({ settings: { school: { id: '123', name: 'Test school' } } }) }));
vi.mock('@/app/Onboarding', () => ({ LoginGate: () => 'Sign in' }));
vi.mock('@/lib/lectio/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lectio/client')>()),
  getPage: mocks.load,
  isFixtureMode: () => false,
}));

import { NotLoggedInError, parseDocument } from '@/lib/lectio/client';
import { SessionGate } from '@/app/SessionGate';
import { queryClient } from '@/lib/lectio/query';

const url = 'https://www.lectio.dk/lectio/123/forside.aspx';
function page(student?: string) {
  return parseDocument(student ? '<meta name="msapplication-starturl" content="SkemaNy.aspx?elevid=' + student + '">' : '<p>Unknown</p>', url);
}

describe('visible student session', () => {
  let container: HTMLDivElement;
  let root: Root;
  const settle = async () => {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  };
  const load = async () => {
    await act(async () => {
      root.render(<QueryClientProvider client={queryClient}><SessionGate fallback="Checking">Private content</SessionGate></QueryClientProvider>);
    });
    await settle();
  };

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    mocks.load.mockReset();
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    queryClient.clear();
  });

  it.each([
    '<nav><a href="SkemaNy.aspx?elevid=42">Student route</a></nav>',
    '<meta name="msapplication-starturl" content="SkemaNy.aspx?type=laerer&elevid=42">',
    '<meta name="msapplication-starturl" content="/lectio/124/SkemaNy.aspx?elevid=42">',
  ])('never mounts the private routes from uncertain identity metadata', async (html) => {
    mocks.load.mockResolvedValue(parseDocument(html, url));
    await load();
    expect(container.textContent).not.toContain('Private content');
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('does not render a private route when identification is missing', async () => {
    mocks.load.mockResolvedValue(page());
    await load();
    expect(container.textContent).not.toContain('Private content');
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('unmounts the private route while rechecking and allows the same student back', async () => {
    let finish!: (doc: Document) => void;
    mocks.load.mockResolvedValueOnce(page('42')).mockImplementationOnce(() => new Promise<Document>((resolve) => { finish = resolve; }));
    await load();
    expect(container.textContent).toContain('Private content');
    await act(async () => { void queryClient.refetchQueries({ queryKey: ['session', '123'] }); });
    await settle();
    expect(container.textContent).toBe('Checking');
    await act(async () => finish(page('42')));
    await settle();
    expect(container.textContent).toContain('Private content');
  });

  it('shows sign-in for an expired session, never the existing route', async () => {
    mocks.load.mockResolvedValueOnce(page('42')).mockRejectedValueOnce(new NotLoggedInError());
    await load();
    await act(async () => { await queryClient.refetchQueries({ queryKey: ['session', '123'] }); });
    await settle();
    expect(container.textContent).toBe('Sign in');
  });

  it('locks rather than displaying the old router after a verified student changes', async () => {
    mocks.load.mockResolvedValueOnce(page('42')).mockResolvedValueOnce(page('43'));
    await load();
    expect(container.textContent).toContain('Private content');
    queryClient.setQueryData(['lectio', 'private'], 'old private query');
    await act(async () => { await queryClient.refetchQueries({ queryKey: ['session', '123'] }); });
    await settle();
    expect(container.textContent).not.toContain('Private content');
    expect(container.textContent).toContain('En anden elev');
    expect(queryClient.getQueryData(['lectio', 'private'])).toBeUndefined();
  });
});
