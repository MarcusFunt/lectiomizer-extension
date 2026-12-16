// @vitest-environment jsdom
import { Activity, act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { HandInCard } from '@/features/assignments/HandInCard';
import type { AssignmentData } from '@/features/assignments/model';

const mocks = vi.hoisted(() => ({ send: vi.fn(), review: vi.fn() }));
vi.mock('@/features/assignments/submission', () => ({
  submissionNeedsReview: mocks.review,
  submissionProblem: 'Afleveringen er ikke bekræftet. Tjek Lectio før du prøver igen.',
  submitAssignmentFile: mocks.send,
}));

const url = 'https://www.lectio.dk/lectio/111/ElevAflevering.aspx?elevid=9&exerciseid=123';
const official = url + '&lectiomizer=fra';
const data = { group: null, handIn: { chooser: { target: 'chooser' }, chosen: '' } } as AssignmentData;
const file = new File(['report'], 'report.pdf');

async function app(options: { offline?: boolean; student?: string } = {}) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const client = new QueryClient();
  if (options.student) client.setQueryData(['session', '111'], options.student);
  const target = document.createElement('div');
  document.body.append(target);
  const root = createRoot(target);
  const render = (mode: 'visible' | 'hidden') => root.render(<QueryClientProvider client={client}><Activity mode={mode}><HandInCard school="111" busy={false}
    loaded={{ url, data, doc: document, ...(options.offline ? { offline: { savedAt: 1 } } : {}) }} lectioUrl={official} />
  </Activity></QueryClientProvider>);
  await act(async () => render('visible'));
  return {
    target,
    setVisible: async (visible: boolean) => { await act(async () => render(visible ? 'visible' : 'hidden')); },
    button: () => target.querySelector<HTMLButtonElement>('button:not([aria-label])')!,
    async pick() {
      const input = target.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [file] });
      await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
    },
    close: async () => { await act(async () => root.unmount()); target.remove(); client.clear(); },
  };
}

describe('hand-in UI', () => {
  it('keeps the selection and official route on unknown, without claiming success or allowing retry', async () => {
    mocks.send.mockReset().mockResolvedValue({ status: 'unknown' });
    const ui = await app({ student: '9' });
    try {
      await ui.pick();
      await act(async () => { ui.button().click(); ui.button().click(); });
      expect(mocks.send).toHaveBeenCalledTimes(1);
      expect(ui.target.querySelector('[role=alert]')?.textContent).toContain('ikke bekræftet');
      expect(ui.target.querySelector('[role=status]')).toBeNull();
      expect(ui.target.textContent).toContain('report.pdf');
      expect(ui.button().disabled).toBe(true);
      expect(ui.target.querySelector('a')?.href).toBe(official);
    } finally { await ui.close(); }
  });

  it('shows the specific link and timestamp only from a confirmed read-back', async () => {
    const href = 'https://www.lectio.dk/lectio/111/dokumenthent.aspx?documentid=4321';
    mocks.send.mockReset().mockResolvedValue({ status: 'confirmed', receipt: { href, label: 'report.pdf', timeText: '10:00' } });
    const ui = await app({ student: '9' });
    try {
      await ui.pick();
      await act(async () => ui.button().click());
      expect(ui.target.querySelector<HTMLAnchorElement>('[role=status] a')?.href).toBe(href);
      expect(ui.target.querySelector('[role=status]')?.textContent).toContain('10:00');
      expect(ui.button().disabled).toBe(true);
    } finally { await ui.close(); }
  });

  it.each([false, true])('recovers the upload UI after a recheck, uncertain=%s', async (uncertain) => {
    mocks.review.mockReset().mockReturnValue(false);
    mocks.send.mockReset().mockImplementation(({ signal }: { signal: AbortSignal }) => new Promise((resolve) => {
      signal.addEventListener('abort', () => resolve({ status: 'unknown' }), { once: true });
    }));
    const ui = await app({ student: '9' });
    try {
      await ui.pick();
      await act(async () => ui.button().click());
      expect(ui.button().disabled).toBe(true);
      mocks.review.mockReturnValue(uncertain);
      await ui.setVisible(false);
      await ui.setVisible(true);
      expect(ui.target.textContent).toContain('report.pdf');
      expect(ui.button().disabled).toBe(uncertain);
      expect(!!ui.target.querySelector('[role=alert]')).toBe(uncertain);
      expect(mocks.send).toHaveBeenCalledTimes(1);
    } finally { await ui.close(); mocks.review.mockReset(); }
  });

  it('offers the official route when offline without letting a cached form post', async () => {
    mocks.send.mockReset();
    const ui = await app({ student: '9', offline: true });
    try {
      expect(ui.target.querySelector('input[type=file]')).toBeNull();
      expect(ui.target.querySelector('a')?.href).toBe(official);
      expect(mocks.send).not.toHaveBeenCalled();
    } finally { await ui.close(); }
  });
});
