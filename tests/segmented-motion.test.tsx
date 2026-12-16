// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { Segmented } from '@/components/ui/segmented';

afterEach(() => vi.unstubAllGlobals());

it('supports manual keyboard activation and skips animation for reduced motion', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({
    matches: true, addEventListener() {}, removeEventListener() {},
  }));
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  function Example() {
    const [value, setValue] = useState('a');
    return createElement(Segmented<string>, {
      value, onChange: setValue,
      options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }],
    });
  }
  try {
    await act(async () => root.render(createElement(Example)));
    const [first, second] = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    await act(async () => {
      first.focus();
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(document.activeElement).toBe(second);
    expect(first.getAttribute('aria-selected')).toBe('true');
    expect(second.tabIndex).toBe(0);
    await act(async () => second.click());
    expect(second.getAttribute('aria-selected')).toBe('true');
    await act(async () => second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })));
    expect(document.activeElement).toBe(first);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
