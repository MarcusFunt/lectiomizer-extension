// @vitest-environment jsdom
import { Activity, act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@/lib/settings', () => ({ useSettings: () => ({ settings: { school: { id: '123' } } }) }));
vi.mock('@/lib/lectio/client', async (original) => ({
  ...(await original<typeof import('@/lib/lectio/client')>()),
  getPage: mocks.load,
}));

import { FeedbackEditor } from '@/features/lesson/FeedbackEditor';
import { useLectioPage } from '@/lib/lectio/query';

const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('editing during a session recheck', () => {
  it('keeps rich text on resume and resets it only when requested', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const target = document.createElement('div');
    document.body.append(target);
    const root = createRoot(target);
    const dirty = vi.fn();
    document.execCommand = vi.fn(() => true);
    const render = (mode: 'visible' | 'hidden', key: number) => root.render(
      <Activity mode={mode}>
        <FeedbackEditor html="<p>Original</p>" resetKey={key} onDirtyChange={dirty} onUpload={vi.fn()} />
      </Activity>,
    );
    try {
      await act(async () => render('visible', 0));
      const editor = target.querySelector<HTMLElement>('[role="textbox"]')!;
      expect(editor.innerHTML).toBe('<p>Original</p>');
      await act(async () => {
        editor.innerHTML = '<p>Unsaved <strong>work</strong></p>';
        editor.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(dirty).toHaveBeenLastCalledWith(true);
      await act(async () => render('hidden', 0));
      await act(async () => render('visible', 0));
      expect(target.querySelector('[role="textbox"]')).toBe(editor);
      expect(editor.innerHTML).toBe('<p>Unsaved <strong>work</strong></p>');
      expect(dirty).toHaveBeenLastCalledWith(true);
      await act(async () => render('visible', 1));
      expect(editor.innerHTML).toBe('<p>Original</p>');
      expect(dirty).toHaveBeenLastCalledWith(false);
    } finally {
      await act(async () => root.unmount());
      target.remove();
    }
  });

  it('retains the form page after query collection and uses the latest action response', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const doc = document.implementation.createHTMLDocument();
    doc.body.textContent = 'Original';
    mocks.load.mockReset().mockResolvedValue(doc);
    const read = (page: Document) => ({ value: page.body.textContent });
    function Form() {
      const page = useLectioPage('example.aspx', read, { gcTime: 0, staleTime: Infinity, retainForm: true });
      const [text, setText] = useState('');
      return <><span>{page.data?.data.value || 'Loading'}</span><input value={text} onChange={(e) => setText(e.target.value)} /></>;
    }
    const client = new QueryClient();
    const target = document.createElement('div');
    document.body.append(target);
    const root = createRoot(target);
    const render = (mode: 'visible' | 'hidden') => root.render(
      <QueryClientProvider client={client}><Activity mode={mode}><Form /></Activity></QueryClientProvider>,
    );
    try {
      await act(async () => render('visible'));
      await act(async () => { await pause(); });
      expect(target.textContent).toContain('Original');
      const input = target.querySelector('input')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Edited');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const [key, first] = client.getQueriesData<{ doc: Document; data: { value: string }; url: string }>({ queryKey: ['lectio'] })[0];
      await act(async () => render('hidden'));
      await act(async () => { await pause(); });
      expect(client.getQueryData(key)).toBeUndefined();
      await act(async () => render('visible'));
      await act(async () => { await pause(); });
      expect(target.querySelector('input')).toBe(input);
      expect(input.value).toBe('Edited');
      expect(target.textContent).toContain('Original');
      expect(mocks.load).toHaveBeenCalledTimes(1);
      const next = { ...first!, data: { value: 'Action response' } };
      await act(async () => { client.setQueryData(key, next); await pause(); });
      await act(async () => render('hidden'));
      await act(async () => { await pause(); });
      await act(async () => render('visible'));
      await act(async () => { await pause(); });
      expect(target.textContent).toContain('Action response');
      expect(input.value).toBe('Edited');
      expect(mocks.load).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => root.unmount());
      target.remove();
      client.clear();
    }
  });
});
