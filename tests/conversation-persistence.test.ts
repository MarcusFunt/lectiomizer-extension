import { beforeEach, describe, expect, it } from 'vitest';

const local: Record<string, unknown> = {};
let failNextWrite = false;
(globalThis as any).browser = {
  runtime: { id: 'test' },
  storage: {
    local: {
      get: async (key: string | null) => key === null ? structuredClone(local) : { [key]: structuredClone(local[key]) },
      set: async (values: Record<string, unknown>) => {
        if (failNextWrite) { failNextWrite = false; throw new Error('storage unavailable'); }
        Object.assign(local, structuredClone(values));
      },
      remove: async (keys: string | string[]) => { for (const key of [keys].flat()) delete local[key]; },
    },
    onChanged: { addListener() {}, removeListener() {} },
  },
};

const { isStorageQuotaError } = await import('@/lib/storage');
const { updateConversation, loadConversations, deleteConversation, saveImages, loadImage } = await import('@/lib/agent/account');
const saveConversation = (value: import('@/lib/agent/account').Conversation) =>
  updateConversation(value.id, () => value);
const conversation = (id: string) => ({ id, title: id, created: 0, updated: 0, turns: [] });

beforeEach(() => {
  for (const key of Object.keys(local)) delete local[key];
  failNextWrite = false;
});

describe('conversation storage', () => {
  it('only treats quota failures as a reason to clear image copies', () => {
    expect(isStorageQuotaError(new DOMException('Full', 'QuotaExceededError'))).toBe(true);
    expect(isStorageQuotaError(new Error('QUOTA_BYTES quota exceeded'))).toBe(true);
    expect(isStorageQuotaError(new Error('storage unavailable'))).toBe(false);
  });

  it('retains both conversations when saves overlap', async () => {
    await Promise.all([saveConversation(conversation('a')), saveConversation(conversation('b'))]);
    expect((await loadConversations()).map(c => c.id).sort()).toEqual(['a', 'b']);
  });

  it('does not resurrect a deleted conversation when another save overlaps', async () => {
    await saveConversation(conversation('a'));
    await Promise.all([deleteConversation('a'), saveConversation(conversation('b'))]);
    expect((await loadConversations()).map(c => c.id)).toEqual(['b']);
  });

  it('applies overlapping changes to the latest conversation', async () => {
    await saveConversation(conversation('a'));
    const append = (text: string) => updateConversation('a', current => current && ({
      ...current, turns: [...current.turns, { role: 'user', text }],
    }));
    await Promise.all([append('first'), append('second')]);
    expect((await loadConversations())[0].turns.map(t => t.role === 'user' && t.text)).toEqual(['first', 'second']);
  });

  it('does not save a late answer after its conversation was deleted', async () => {
    await saveConversation(conversation('a'));
    const [, result] = await Promise.all([
      deleteConversation('a'),
      updateConversation('a', current => current && ({ ...current, updated: 1 })),
    ]);
    expect(result).toBeUndefined();
    expect(await loadConversations()).toEqual([]);
  });

  it('allows later saves after a storage failure', async () => {
    failNextWrite = true;
    const results = await Promise.allSettled([saveConversation(conversation('a')), saveConversation(conversation('b'))]);
    expect(results.map(r => r.status)).toEqual(['rejected', 'fulfilled']);
    expect((await loadConversations()).map(c => c.id)).toEqual(['b']);
  });
});

describe('image storage budget', () => {
  it('limits the combined size of newly attached images and preserves their positions', async () => {
    const twoMiB = 'x'.repeat(2 * 1024 * 1024);
    const keys = await saveImages('a', [twoMiB, twoMiB]);
    expect(keys.map(Boolean)).toEqual([true, false]);
    expect(await loadImage(keys[0])).toBe(twoMiB);
  });

  it('keeps older smaller images when a larger old image no longer fits', async () => {
    const mib = 1024 * 1024;
    const [small] = await saveImages('small', ['s'.repeat(mib)]);
    await new Promise(resolve => setTimeout(resolve, 2));
    await saveImages('large', ['l'.repeat(2 * mib)]);
    await new Promise(resolve => setTimeout(resolve, 2));
    await saveImages('new', ['n'.repeat(2 * mib)]);
    expect((await loadImage(small))?.length).toBe(mib);
  });
});
