import { describe, expect, it } from 'vitest';
import { inWeek, messageStats, type MessageRowLite } from '@/features/wrapped/stats';
import type { RawLesson } from '@/features/schedule/lessons';

const now = new Date(2026, 11, 17, 12);
const row = (starter: string, changed: string, sender = starter): MessageRowLite => ({ starter, changed, sender, unread: false, attachment: false });

describe('Wrapped message accuracy', () => {
  it('does not count threads with an unknown date in the school year', () => {
    const stats = messageStats([row('Lene', '1/10'), row('Ole', '')], [row('Mig', '1/10')], 2026, now);
    expect(stats.threads).toBe(1);
    expect(stats.received).toBe(1);
  });

  it('does not mistake the latest sender for the thread starter', () => {
    const stats = messageStats([row('', '1/10', 'Lene')], [row('Mig', '1/10')], 2026, now);
    expect(stats.received).toBeNull();
    expect(stats.topSender).toBeNull();
  });

  it('excludes lessons before August from the first school-year week', () => {
    const lessons = [
      { id: 'july', start: '2026-07-29T08:00:00', end: '2026-07-29T09:00:00' },
      { id: 'august', start: '2026-08-01T08:00:00', end: '2026-08-01T09:00:00' },
    ] as RawLesson[];
    expect(inWeek(lessons, { week: 31, year: 2026 }, 2026).map(l => l.id)).toEqual(['august']);
  });
});
