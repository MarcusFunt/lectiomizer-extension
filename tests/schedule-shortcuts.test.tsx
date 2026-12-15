// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { Calendar } from '@/components/ui/date-picker';
import { canUseScheduleShortcut } from '@/features/schedule/schedule-shortcuts';

describe('schedule shortcuts', () => {
  it('lets the calendar handle arrows without also navigating the schedule', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const navigate = vi.fn();
    const handler = (event: KeyboardEvent) => {
      if (canUseScheduleShortcut(event) && ['ArrowLeft', 'ArrowRight', 't', 'T'].includes(event.key)) navigate(event.key);
    };
    window.addEventListener('keydown', handler);
    try {
      await act(async () => root.render(<Calendar value="2026-12-15" onSelect={() => {}} />));
      const day = container.querySelector('[data-day="2026-12-15"]')!;
      await act(async () => { day.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); });
      expect(document.activeElement?.getAttribute('data-day')).toBe('2026-12-16');
      expect(navigate).not.toHaveBeenCalled();
      day.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }));
      expect(navigate).not.toHaveBeenCalled();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(navigate).toHaveBeenCalledWith('ArrowRight');
    } finally {
      window.removeEventListener('keydown', handler);
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it('ignores editable controls, modified keys, and handled events', () => {
    const input = document.createElement('input');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const button = document.createElement('button');
    dialog.append(button);
    for (const target of [input, editable, button]) {
      const event = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true });
      Object.defineProperty(event, 'target', { value: target });
      expect(canUseScheduleShortcut(event)).toBe(false);
    }
    const modified = new KeyboardEvent('keydown', { key: 'ArrowLeft', ctrlKey: true });
    Object.defineProperty(modified, 'target', { value: document.body });
    expect(canUseScheduleShortcut(modified)).toBe(false);
    const handled = new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true });
    Object.defineProperty(handled, 'target', { value: document.body });
    handled.preventDefault();
    expect(canUseScheduleShortcut(handled)).toBe(false);
  });
});
