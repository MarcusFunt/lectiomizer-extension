// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { HoldPicker } from '@/features/assignments/HoldPicker';

it('scrolls to the selected hold when the popover opens, before any arrow keys are pressed', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const scroll = vi.fn();
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scroll;
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  try {
    const holds = Array.from({ length: 40 }, (_, i) => `L${i + 1}d MA`);
    await act(async () => root.render(createElement(HoldPicker, {
      holds, counts: new Map(), total: 0, value: 'L1d MA', onChange: vi.fn(),
    })));
    await act(async () => container.querySelector('button')!.click());
    const selected = document.querySelector('[role="option"][aria-selected="true"]');
    expect(selected).toBeTruthy();
    expect(scroll.mock.instances).toContain(selected);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    HTMLElement.prototype.scrollIntoView = original;
    vi.unstubAllGlobals();
  }
});
