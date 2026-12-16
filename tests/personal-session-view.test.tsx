// @vitest-environment jsdom
import { act, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createPortal } from 'react-dom';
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
  const load = async (content: ReactNode = 'Private content') => {
    await act(async () => {
      root.render(<QueryClientProvider client={queryClient}><SessionGate fallback="Checking">{content}</SessionGate></QueryClientProvider>);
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

  function DraftEditor() {
    const [file, setFile] = useState<File | null>(null);
    return (
      <>
        <div data-testid="editor">
          <textarea defaultValue="" />
          <button onClick={() => setFile(new File(['draft'], 'draft.txt'))}>Choose file</button>
          <span>{file?.name}</span>
        </div>
        {createPortal(<div data-testid="editor-portal">Editor popup</div>, document.body)}
      </>
    );
  }

  it('keeps unsent text and files while a session recheck is pending', async () => {
    let finish!: (doc: Document) => void;
    mocks.load.mockResolvedValueOnce(page('42')).mockImplementationOnce(() => new Promise<Document>((resolve) => { finish = resolve; }));
    await load(<DraftEditor />);
    const editor = container.querySelector<HTMLElement>('[data-testid="editor"]')!;
    const text = editor.querySelector('textarea')!;
    text.value = 'Unsent work';
    await act(async () => editor.querySelector('button')!.click());
    await act(async () => { void queryClient.refetchQueries({ queryKey: ['session', '123'] }); });
    await settle();
    expect(container.textContent).toContain('Checking');
    expect(getComputedStyle(editor).display).toBe('none');
    expect(getComputedStyle(document.querySelector('[data-testid="editor-portal"]')!).display).toBe('none');
    await act(async () => finish(page('42')));
    await settle();
    expect(container.querySelector('[data-testid="editor"]')).toBe(editor);
    expect(text.value).toBe('Unsent work');
    expect(editor.textContent).toContain('draft.txt');
    expect(getComputedStyle(editor).display).not.toBe('none');
  });

  it.each([new Error('offline'), new NotLoggedInError()])('restores a draft after a failed recheck for the same student', async (error) => {
    mocks.load.mockResolvedValueOnce(page('42')).mockRejectedValueOnce(error).mockResolvedValueOnce(page('42'));
    await load(<DraftEditor />);
    const editor = container.querySelector<HTMLElement>('[data-testid="editor"]')!;
    const text = editor.querySelector('textarea')!;
    text.value = 'Unsent work';
    await act(async () => { await queryClient.refetchQueries({ queryKey: ['session', '123'] }); });
    await settle();
    expect(getComputedStyle(editor).display).toBe('none');
    await act(async () => { await queryClient.refetchQueries({ queryKey: ['session', '123'] }); });
    await settle();
    expect(container.querySelector('[data-testid="editor"]')).toBe(editor);
    expect(text.value).toBe('Unsent work');
    expect(getComputedStyle(editor).display).not.toBe('none');
  });

  it('shows sign-in for an expired session, never the existing route', async () => {
    mocks.load.mockResolvedValueOnce(page('42')).mockRejectedValueOnce(new NotLoggedInError());
    await load();
    await act(async () => { await queryClient.refetchQueries({ queryKey: ['session', '123'] }); });
    await settle();
    expect(container.textContent).toBe('Sign in');
  });

  it('discards the previous editor and cached pages when the verified student changes', async () => {
    mocks.load.mockResolvedValueOnce(page('42')).mockResolvedValueOnce(page('43'));
    await load(<DraftEditor />);
    const editor = container.querySelector<HTMLElement>('[data-testid="editor"]')!;
    editor.querySelector('textarea')!.value = 'Unsent work';
    queryClient.setQueryData(['lectio', 'private'], 'old private query');
    await act(async () => { await queryClient.refetchQueries({ queryKey: ['session', '123'] }); });
    await settle();
    expect(container.querySelector('[data-testid="editor"]')).toBeNull();
    expect(document.querySelector('[data-testid="editor-portal"]')).toBeNull();
    expect(container.textContent).toContain('En anden elev');
    expect(queryClient.getQueryData(['lectio', 'private'])).toBeUndefined();
  });
});
