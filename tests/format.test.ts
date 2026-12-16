import { describe, expect, it } from 'vitest';
import { untilText } from '@/lib/format';

const now = new Date(2026, 11, 15, 12, 0);
const later = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

describe('untilText', () => {
  it('says "dag" for one day and "dage" for more', () => {
    expect(untilText(later(26), now)).toBe('om 1 dag');
    expect(untilText(later(40), now)).toBe('om 2 dage');
  });
});
