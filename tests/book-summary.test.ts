// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { BookSummary } from '@/features/books/BookSummary';
import { toReaderPage } from '@/lib/ibog/render';
import { ACCOUNT_DEFAULTS, loadAccount } from '@/lib/agent/account';
import { http } from '@/lib/http';

vi.mock('@/lib/agent/account', async original => ({
  ...await original<typeof import('@/lib/agent/account')>(), loadAccount: vi.fn(),
}));
vi.mock('@/lib/sync/hooks', () => ({ send: async () => ({ ok: true, token: 'test' }) }));
vi.mock('@/lib/http', () => ({ http: vi.fn() }));

it('sends only the selected page on demand, then toggles the answer without another request', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubEnv('VITE_ENABLE_IBOG_ASSISTANT', 'true');
  const el = document.createElement('div');
  const root = createRoot(el);
  const host = 'bio.systime.dk';
  const page = toReaderPage({ page: { title: 'Cellen' }, content: { main: [
    { type: 'text', id: 1, content: { bodytext: '<p>Celler indeholder DNA.</p>' } },
  ] } }, host, 4);
  const click = () => act(async () => { el.querySelector('button')!.click(); });
  try {
    await act(async () => root.render(createElement(BookSummary, { host, id: 4, page })));
    expect(loadAccount).not.toHaveBeenCalled();
    vi.mocked(loadAccount).mockResolvedValueOnce(ACCOUNT_DEFAULTS);
    await click();
    expect(el.querySelector('a')?.hash).toBe('#/chat');
    expect(http).not.toHaveBeenCalled();
    vi.mocked(loadAccount).mockResolvedValue({ ...ACCOUNT_DEFAULTS, connected: true, planEnabled: true, models: [{ slug: 'test', name: 'Test' }] });
    const events = [
      { type: 'response.output_text.delta', item_id: 'a', delta: 'Kort overblik' },
      { type: 'response.completed' },
    ];
    vi.mocked(http).mockResolvedValue(new Response(events.map(e => 'data: ' + JSON.stringify(e) + '\n\n').join('')));
    await import('@/features/chat/jobs');
    await click();
    await vi.waitFor(() => expect(el.textContent).toContain('Kort overblik'));
    const body = JSON.parse(String(vi.mocked(http).mock.calls[0][1]?.body));
    expect(body.input).toEqual([{ role: 'user', content: 'Cellen\n\nCeller indeholder DNA.' }]);
    expect(body.tools).toEqual([]);
    await click();
    expect(el.textContent).not.toContain('Kort overblik');
    await click();
    expect(el.textContent).toContain('Kort overblik');
    expect(http).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
