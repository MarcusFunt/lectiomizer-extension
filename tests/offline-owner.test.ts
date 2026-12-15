// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyIndex, planSave, type SavedEntry } from '@/lib/lectio/offline';
const entry = (url: string): SavedEntry => ({ url, key: 'key:' + url, savedAt: 1, size: 10, hash: 'hash' });

describe('offline ownership', () => {
  it('does not save or change the index when the owner is unknown', () => {
    const index = planSave(emptyIndex(), entry('old'), '42').index;
    expect(planSave(index, entry('new'), null)).toEqual({ index, drop: [], write: false });
  });
  it('drops legacy entries without a proven owner before saving for a student', () => {
    const index = { ...emptyIndex(), entries: [entry('old')] };
    const plan = planSave(index, entry('new'), '42');
    expect(plan.index).toMatchObject({ owner: '42', entries: [entry('new')] });
    expect(plan.drop).toEqual(['key:old']);
  });
});
