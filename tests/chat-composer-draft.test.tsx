// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Composer } from '@/features/chat/ChatPage';

describe('chat composer drafts', () => {
  let root: Root;
  let element: HTMLDivElement;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    element = document.createElement('div');
    document.body.appendChild(element);
    root = createRoot(element);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    element.remove();
    vi.unstubAllGlobals();
  });
  function type(text: string) {
    const input = element.querySelector('textarea')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  it('keeps new typing while a previous draft is being saved', async () => {
    let finish!: (value: boolean) => void;
    const onSend = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
    await act(async () => root.render(<Composer onSend={onSend} onStop={() => {}} onNotice={() => {}} running={false} />));
    await act(async () => type('Første spørgsmål'));
    await act(async () => { element.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(onSend).toHaveBeenCalledWith('Første spørgsmål', []);
    await act(async () => type('Ny tekst'));
    await act(async () => finish(true));
    expect(element.querySelector('textarea')!.value).toBe('Ny tekst');
  });
});
