import { describe, expect, it } from 'vitest';
import { parseAssignmentDeadline } from '@/lib/lectio/readers/deadline.js';

describe('Lectio assignment deadline', () => {
  it('uses Danish winter and summer time rather than the device zone', () => {
    expect(parseAssignmentDeadline('15/12-2026 14:30')?.toISOString()).toBe('2026-12-15T13:30:00.000Z');
    expect(parseAssignmentDeadline('15/7-2026 14:30:25')?.toISOString()).toBe('2026-07-15T12:30:25.000Z');
  });
  it('does not imply a precise instant for missing, impossible, or ambiguous deadlines', () => {
    for (const raw of ['16/12-2026', '31/2-2026 14:30', '29/3-2026 02:30', '25/10-2026 02:30', '15/7-2026 14:99']) {
      expect(parseAssignmentDeadline(raw)).toBeNull();
    }
  });
});
