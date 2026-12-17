// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ page: vi.fn(), saved: {} as Record<string, unknown>, save: vi.fn() }));
vi.mock('@/lib/lectio/client', async original => ({ ...await original<typeof import('@/lib/lectio/client')>(), getPage: mocks.page }));
vi.mock('@/lib/lectio/query', async original => ({ ...await original<typeof import('@/lib/lectio/query')>(), useSchoolId: () => '123' }));
vi.mock('@/lib/lectio/readers/schedule.js', async original => ({
  ...await original<typeof import('@/lib/lectio/readers/schedule.js')>(),
  readSchedule: () => [],
}));
vi.mock('@/lib/storage', async original => ({
  ...await original<typeof import('@/lib/storage')>(),
  getItem: async () => mocks.saved,
  setItem: async (...args: unknown[]) => mocks.save(...args),
}));
import { useYearLessons } from '@/features/wrapped/useYearLessons';

describe('finished week cache', () => {
  let root: Root;
  let element: HTMLDivElement;
  let client: QueryClient;
  const now = new Date(2026, 7, 3, 12);
  function Screen() {
    const state = useYearLessons(2026, '123', true, now);
    return <><p>{state.done}/{state.weeks.length}</p><button aria-label="Refresh" onClick={state.refresh} /></>;
  }
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    mocks.page.mockReset().mockResolvedValue({});
    mocks.save.mockReset().mockResolvedValue(undefined);
    mocks.saved = {};
    element = document.createElement('div');
    document.body.appendChild(element);
    root = createRoot(element);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    element.remove();
    vi.unstubAllGlobals();
  });
  async function mount() {
    await act(async () => root.render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>));
    for (let i = 0; i < 50 && element.textContent !== '2/2'; i++) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    }
    expect(element.textContent).toBe('2/2');
  }
  it('refetches old untimestamped weeks instead of keeping them forever', async () => {
    mocks.saved = { '312026': [] };
    await mount();
    expect(mocks.page.mock.calls.some(([url]) => String(url).includes('week=312026'))).toBe(true);
  });

  it('reuses a recently fetched finished week', async () => {
    mocks.saved = { '312026': { lessons: [], savedAt: Date.now() } };
    await mount();
    expect(mocks.page.mock.calls.some(([url]) => String(url).includes('week=312026'))).toBe(false);
  });

  it('can explicitly refresh even a fresh finished week', async () => {
    mocks.saved = { '312026': { lessons: [], savedAt: Date.now() } };
    await mount();
    mocks.page.mockClear();
    await act(async () => { element.querySelector('button')!.click(); });
    for (let i = 0; i < 50 && !mocks.page.mock.calls.some(([url]) => String(url).includes('week=312026')); i++) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    }
    expect(mocks.page.mock.calls.some(([url]) => String(url).includes('week=312026'))).toBe(true);
  });

  it('refetches a finished week after its cache expires', async () => {
    mocks.saved = { '312026': { lessons: [], savedAt: Date.now() - 8 * 86400_000 } };
    await mount();
    expect(mocks.page.mock.calls.some(([url]) => String(url).includes('week=312026'))).toBe(true);
  });
});
