import { describe, expect, it, vi } from 'vitest';
import { createRoutePreloader } from '@/app/route-preload';

describe('route code preloading', () => {
  it('shares an in-flight load and retains successful loads', async () => {
    let finish!: () => void;
    const loader = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const preload = createRoutePreloader({ '/schedule': loader });
    const first = preload('/schedule');
    const second = preload('/schedule');
    expect(first).toBe(second);
    await Promise.resolve();
    expect(loader).toHaveBeenCalledTimes(1);
    finish();
    await first;
    expect(preload('/schedule')).toBe(first);
  });

  it('allows a failed load to be retried without an unhandled rejection', async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
    const preload = createRoutePreloader({ '/schedule': loader });
    await expect(preload('/schedule')).resolves.toBeUndefined();
    await expect(preload('/schedule')).resolves.toBeUndefined();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('ignores unknown paths and inherited object properties', async () => {
    const loader = vi.fn().mockResolvedValue(undefined);
    const preload = createRoutePreloader({ '/schedule': loader });
    await preload('/unknown');
    await preload('__proto__');
    expect(loader).not.toHaveBeenCalled();
  });
});
