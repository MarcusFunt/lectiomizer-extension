import { describe, expect, it } from 'vitest';
import { createPageLocks } from '@/lib/lectio/page-lock';

const turn = () => new Promise<void>(resolve => setImmediate(resolve));
function generator(seed: number) {
  let bits = seed;
  return (limit: number) => {
    bits ^= bits << 13;
    bits ^= bits >>> 17;
    bits ^= bits << 5;
    return (bits >>> 0) % limit;
  };
}

describe('repeatable interleavings of the session scheduler', () => {
  it.each(Array.from({ length: 24 }, (_, i) => 37 + i * 101))('drains mixed readers, writers and faults (seed %i)', async (seed) => {
    const random = generator(seed);
    const locks = createPageLocks();
    const planned = Array.from({ length: 40 }, (_, index) => ({
      index, name: ['session', 'preview', 'files'][random(3)],
      mode: random(3) === 0 ? 'exclusive' as const : 'shared' as const,
      fails: random(5) === 0, release: Promise.withResolvers<void>(),
    }));
    const active = new Set<number>();
    const started = new Set<number>();
    const completed = new Set<number>();
    const observed: Promise<void>[] = [];
    let queued = 0;
    while (completed.size < planned.length) {
      if (queued < planned.length && (!active.size || random(2) === 0)) {
        const job = planned[queued++];
        const promise = locks.request(job.name, { mode: job.mode }, async () => {
          expect(started.has(job.index)).toBe(false);
          expect(planned.slice(0, job.index).filter(j => j.name === job.name).every(j => started.has(j.index))).toBe(true);
          const coholders = [...active].map(i => planned[i]).filter(holder => holder.name === job.name);
          if (job.mode === 'exclusive') expect(coholders).toEqual([]);
          else expect(coholders.every(holder => holder.mode === 'shared')).toBe(true);
          started.add(job.index);
          active.add(job.index);
          await job.release.promise;
          active.delete(job.index);
          if (job.fails) throw new Error('injected holder fault');
          return job.index;
        }).then(
          (value) => { expect(job.fails).toBe(false); expect(value).toBe(job.index); },
          (error: unknown) => { expect(job.fails).toBe(true); expect(error).toMatchObject({ message: 'injected holder fault' }); },
        );
        // Retain assertions while avoiding a floating unhandled rejection.
        void promise.catch(() => {});
        observed.push(promise);
      } else {
        expect(active.size).toBeGreaterThan(0);
        const id = [...active][random(active.size)];
        planned[id].release.resolve();
        completed.add(id);
      }
      await turn();
    }
    await Promise.all(observed);
    expect(started.size).toBe(planned.length);
    expect(active.size).toBe(0);
    for (const name of ['session', 'preview', 'files']) {
      await expect(locks.request(name, { mode: 'exclusive' }, () => 'drained')).resolves.toBe('drained');
    }
  });
});
