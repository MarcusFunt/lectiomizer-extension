// Attached images: retries send them again, and their saved copies are pruned and deleted.
import { describe, expect, it } from 'vitest';

const local: Record<string, any> = {};
(globalThis as any).browser = {
  runtime: { id: 'test' },
  storage: {
    local: {
      get: async (key: string | string[] | null) => (key === null ? { ...local } : Object.fromEntries(([] as string[]).concat(key).map((k) => [k, local[k]]))),
      set: async (values: Record<string, any>) => void Object.assign(local, structuredClone(values)),
      remove: async (key: string | string[]) => {
        for (const k of ([] as string[]).concat(key)) delete local[k];
      },
    },
    onChanged: { addListener() {}, removeListener() {} },
  },
};
const { inputFromTurns, userMessage } = await import('@/lib/agent/agent');
const { withImages } = await import('@/features/chat/jobs');

describe('retrying keeps attached images', () => {
  it('puts the full images back from the remembered history, also for earlier questions', () => {
    const turns: any[] = [
      { role: 'user', text: 'Se opgaven', images: ['thumb-a'] },
      { role: 'assistant', parts: [{ type: 'text', text: 'Den handler om x.' }] },
      { role: 'user', text: 'Hvad med spørgsmål 2?' },
    ];
    const remembered = [userMessage('Se opgaven', ['data:full-a']), { role: 'assistant', content: 'Den handler om x.' }, userMessage('Hvad med spørgsmål 2?')];
    const input = withImages(inputFromTurns(turns), turns, remembered);
    expect(input[0]).toEqual(userMessage('Se opgaven', ['data:full-a']));
    expect(input[2]).toEqual({ role: 'user', content: 'Hvad med spørgsmål 2?' });
    // Nothing remembered (after a reload): the note about the missing image stays.
    expect(withImages(inputFromTurns(turns), turns)[0].content).toMatch(/ikke længere er med/);
  });
});

describe('saved image copies', () => {
  it('keep within a byte budget, newest first, and go with the conversation', async () => {
    const { saveImages, loadImage, deleteConversation, updateConversation } = await import('@/lib/agent/account');
    const { itemKeys } = await import('@/lib/storage');
    const mb = 'x'.repeat(1024 * 1024);
    const [first] = await saveImages('a', [mb]);
    expect(await loadImage(first)).toBe(mb);
    await new Promise((r) => setTimeout(r, 2));
    await saveImages('b0', [mb]);
    await new Promise((r) => setTimeout(r, 2));
    await saveImages('b1', [mb]);
    await new Promise((r) => setTimeout(r, 2));
    // A fourth megabyte doesn't fit in 3 MB: the oldest (conversation a) goes.
    const [, tooBig] = await saveImages('b2', [mb, 'y'.repeat(4 * 1024 * 1024)]);
    expect(tooBig).toBe('');
    expect(await itemKeys('chatImage:')).toHaveLength(3);
    expect(await loadImage(first)).toBeNull();
    await updateConversation('b0', () => ({ id: 'b0', title: 't', created: 0, updated: 0, turns: [] }));
    await deleteConversation('b0');
    expect((await itemKeys('chatImage:')).some((k) => k.startsWith('chatImage:b0:'))).toBe(false);
    expect(await itemKeys('chatImage:')).toHaveLength(2);
  });
});

describe('asking', () => {
  it('asks once when Send is clicked twice while the images save', async () => {
    const { ask } = await import('@/features/chat/jobs');
    const context: any = { schoolId: '1', school: 'S', name: 'E', model: 'm', effort: '', mode: 'key' };
    const image = { url: 'data:u', thumb: 'data:t', view: 'data:v' };
    const [a, b] = await Promise.all([ask('twice', 'Se', context, [image]), ask('twice', 'Se', context, [image])]);
    expect([a, b].filter((r) => r === null)).toHaveLength(1);
  });
});
