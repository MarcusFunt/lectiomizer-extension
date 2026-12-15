import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const fake = vi.hoisted(() => ({ data: new Map<string, unknown>() }));
vi.mock('@/lib/storage', () => ({ accountIsolationEnabled: () => false,
  getItem: async (key: string, fallback: unknown) => fake.data.get(key) ?? fallback,
  setItem: async (key: string, value: unknown) => { fake.data.set(key, value); },
}));
const prefs = { enabled: true, token: 'synthetic', port: 47123 };
const command = { id: 'opaque', name: 'get_overview', arguments: {} };
const answer = () => new Response(JSON.stringify(command));
const stop = async (changed: object) => { fake.data.set('mcpBridge', { ...prefs, ...changed }); };
const valid = { ok: true, text: 'synthetic result' };

describe('local MCP bridge consent and in-flight work', () => {
  beforeEach(() => { vi.resetModules(); fake.data.clear(); fake.data.set('mcpBridge', prefs); });
  afterEach(() => vi.unstubAllGlobals());

  it('does not poll while disabled', async () => {
    await stop({ enabled: false });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { startBridge } = await import('@/lib/agent/bridge');
    const runner = vi.fn();
    await startBridge(runner);
    expect(fetch).not.toHaveBeenCalled();
    expect(runner).not.toHaveBeenCalled();
  });

  it.each([{ enabled: false }, { token: 'new' }, { port: 47124 }])('drops work when preferences change during a poll: %j', async (changed) => {
    const fetch = vi.fn().mockImplementationOnce(async () => { await stop(changed); return answer(); })
      .mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal('fetch', fetch);
    const { startBridge } = await import('@/lib/agent/bridge');
    const runner = vi.fn(async () => valid);
    await startBridge(runner);
    expect(runner).not.toHaveBeenCalled();
    expect(fetch.mock.calls.some(([url]) => url.endsWith('/bridge/result'))).toBe(false);
  });

  it('does not disclose a result if the owner turns off MCP while it runs', async () => {
    const result = Promise.withResolvers<typeof valid>();
    const fetch = vi.fn().mockResolvedValueOnce(answer()).mockImplementation(async () => {
      await stop({ enabled: false });
      return new Response(null, { status: 401 });
    });
    vi.stubGlobal('fetch', fetch);
    const { startBridge } = await import('@/lib/agent/bridge');
    const runner = vi.fn(() => result.promise);
    await startBridge(runner);
    expect(runner).toHaveBeenCalledOnce();
    result.resolve(valid);
    await new Promise(resolve => setImmediate(resolve));
    expect(fetch.mock.calls.some(([url]) => url.endsWith('/bridge/result'))).toBe(false);
  });
});
