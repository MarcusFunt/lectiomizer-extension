import { afterEach, describe, expect, it, vi } from 'vitest';
import { inverseTransform, motionScrollBehavior, prefersReducedMotion } from '@/lib/motion';
import { isInitialLectioFetch } from '@/components/ui/fetch-progress';

afterEach(() => vi.unstubAllGlobals());

describe('motion preferences', () => {
  it('uses instant scrolling when reduced motion is requested', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(prefersReducedMotion()).toBe(true);
    expect(motionScrollBehavior()).toBe('auto');
  });

  it('uses smooth scrolling when motion is allowed', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(motionScrollBehavior()).toBe('smooth');
  });

  it('works when media queries are unavailable', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('segment transitions', () => {
  const box = { left: 10, top: 5, width: 40, height: 20 };
  it('maps the visible position and size onto the new box', () => {
    expect(inverseTransform(box, { left: 50, top: 10, width: 80, height: 20 }))
      .toBe('translate(-40px, -5px) scale(0.5, 1)');
  });
  it('skips unchanged and invalid geometry', () => {
    expect(inverseTransform(box, box)).toBeNull();
    expect(inverseTransform(box, { ...box, width: 0 })).toBeNull();
    expect(inverseTransform({ ...box, height: 0 }, box)).toBeNull();
  });
});

describe('foreground loading', () => {
  const query = (key: string, data: unknown, observers: number) => ({
    queryKey: [key], state: { data }, getObserversCount: () => observers,
  }) as unknown as Parameters<typeof isInitialLectioFetch>[0];
  it('shows only observed first-time Lectio requests', () => {
    expect(isInitialLectioFetch(query('lectio', undefined, 1))).toBe(true);
    expect(isInitialLectioFetch(query('lectio', { cached: true }, 1))).toBe(false);
    expect(isInitialLectioFetch(query('lectio', undefined, 0))).toBe(false);
    expect(isInitialLectioFetch(query('session', undefined, 1))).toBe(false);
  });
});
