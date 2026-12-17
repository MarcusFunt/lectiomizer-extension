// @vitest-environment jsdom
import { Activity, act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ send: vi.fn(), keep: vi.fn(), discard: vi.fn(), save: vi.fn() }));
vi.mock('@/features/messages/data', async () => {
  const { useQuery } = await import('@tanstack/react-query');
  return {
    useCompose: () => useQuery({
      queryKey: ['compose-test'],
      gcTime: 0,
      staleTime: Infinity,
      refetchOnMount: 'always',
      queryFn: async () => {
        const subject = document.createElement('input');
        subject.value = 'Subject';
        const body = document.createElement('textarea');
        body.value = 'Body';
        return { url: 'https://www.lectio.dk/lectio/111/beskeder2.aspx', doc: document,
          data: { compose: { subject, body, me: { ids: [], name: '' },
            recipients: [{ id: '1', name: 'Recipient', full: 'Recipient', remove: null }],
            sources: [], search: {}, files: [], errors: [], chooser: null, noReply: null } } };
      },
    }),
    useDirectory: () => ({ data: [] }),
    useSendMessage: () => ({ mutateAsync: mocks.send }),
    recipientSources: () => [],
    fieldName: () => '',
    keyOf: (url: string) => ['lectio', url],
    read: () => ({}),
  };
});
vi.mock('@/lib/lectio/query', () => ({ useLectioAction: () => ({ mutate: vi.fn() }) }));
vi.mock('@/lib/settings', () => ({ useSettings: () => ({ settings: { messageSignature: '' } }) }));
vi.mock('@/features/messages/drafts', () => ({
  useDraft: () => ({ loaded: true, stored: null, save: mocks.save, discard: mocks.discard, keepAs: mocks.keep }),
}));
vi.mock('@/features/messages/Format', () => ({
  FormatBar: () => null,
  useFormatting: () => ({ onKeyDown: () => false }),
}));
vi.mock('@/features/messages/MessageFiles', () => ({
  AttachButton: () => null, MessageFiles: () => null,
  useMessageFiles: () => ({ files: [], add: vi.fn(), clear: vi.fn() }),
}));
vi.mock('@/features/messages/Templates', () => ({ TemplateMenu: () => null }));
vi.mock('@/features/messages/parts', () => ({
  InlineError: () => null, PersonAvatar: () => null, errorText: String,
}));

import { ComposePane } from '@/features/messages/ComposePane';

describe('composer during a session recheck', () => {
  it.each(['sent', 'draft'] as const)('finishes a %s action after the view resumes', async (kind) => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const pending = Promise.withResolvers<void>();
    mocks.send.mockReset().mockReturnValue(pending.promise);
    mocks.keep.mockReset().mockReturnValue(pending.promise);
    mocks.discard.mockReset();
    mocks.save.mockReset();
    const onSent = vi.fn(), onDraftSaved = vi.fn();
    const client = new QueryClient();
    const target = document.createElement('div');
    document.body.append(target);
    const root = createRoot(target);
    const render = (mode: 'visible' | 'hidden') => root.render(
      <QueryClientProvider client={client}><Activity mode={mode}>
        <ComposePane to={null} listUrl="list" lectioHref="official" onBack={() => {}}
          onSent={onSent} onDraftSaved={onDraftSaved} />
      </Activity></QueryClientProvider>,
    );
    try {
      await act(async () => render('visible'));
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
      const body = target.querySelector<HTMLTextAreaElement>('textarea')!;
      expect(body.value).toBe('Body');
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(body, 'Edited draft');
        body.dispatchEvent(new Event('input', { bubbles: true }));
      });
      if (kind === 'sent') {
        await act(async () => target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
        expect(mocks.send).toHaveBeenCalledTimes(1);
      } else {
        const save = Array.from(target.querySelectorAll('button')).find((b) => b.textContent?.includes('Gem kladde'))!;
        await act(async () => save.click());
        expect(mocks.keep).toHaveBeenCalledTimes(1);
      }
      await act(async () => { render('hidden'); await new Promise((resolve) => setTimeout(resolve, 20)); });
      await act(async () => pending.resolve());
      expect(onSent).not.toHaveBeenCalled();
      expect(onDraftSaved).not.toHaveBeenCalled();
      await act(async () => { render('visible'); await new Promise((resolve) => setTimeout(resolve, 20)); });
      expect(target.querySelector('textarea')).toBe(body);
      expect(body.value).toBe('Edited draft');
      expect(kind === 'sent' ? onSent : onDraftSaved).toHaveBeenCalledTimes(1);
      expect(kind === 'sent' ? onDraftSaved : onSent).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      target.remove();
      client.clear();
    }
  });
});
