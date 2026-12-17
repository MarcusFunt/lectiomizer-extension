import { describe, expect, it } from 'vitest';
import { absenceDay, absenceStat, absenceTimeline, assignmentStats, inWeek, isWrappedSeason, lessonStats, messageStats, parseHours, parseListDate, persona, schoolYearWeeks, weekFinished, type MessageRowLite, type SlimLesson } from '@/features/wrapped/stats';
import type { AbsenceRow } from '@/features/absence/absence-utils';
import type { RawLesson } from '@/features/schedule/lessons';

const lesson = (over: Partial<SlimLesson> & { start: string; end: string }): SlimLesson => ({
  id: over.id ?? over.start,
  status: 'normal',
  title: '',
  holds: ['3a Ma'],
  teachers: ['Lene Madsen (lm)'],
  rooms: ['21'],
  ...over,
});

describe('lessonStats', () => {
  const now = new Date('2026-11-27T12:00:00');
  const lessons: SlimLesson[] = [
    lesson({ start: '2026-11-02T08:00:00', end: '2026-11-02T09:30:00' }),
    lesson({ start: '2026-11-03T08:00:00', end: '2026-11-03T09:30:00', holds: ['3a Da'], rooms: ['12'] }),
    lesson({ start: '2026-11-04T08:00:00', end: '2026-11-04T09:30:00', status: 'cancelled', holds: ['3a Da'] }),
    lesson({ start: '2026-11-05T08:00:00', end: '2026-11-05T09:30:00', status: 'changed' }),
    lesson({ start: '2026-11-10T08:00:00', end: '2026-11-10T09:30:00' }),
    // duplicate id, an event without a team, and one in the future: none counted
    lesson({ id: '2026-11-10T08:00:00', start: '2026-11-10T08:00:00', end: '2026-11-10T09:30:00' }),
    lesson({ start: '2026-11-11T08:00:00', end: '2026-11-11T15:00:00', holds: [] }),
    lesson({ start: '2026-12-01T08:00:00', end: '2026-12-01T09:30:00' }),
  ];

  it('counts held and cancelled lessons with hours', () => {
    const s = lessonStats(lessons, now);
    expect(s.held).toBe(4);
    expect(s.hours).toBe(6);
    expect(s.cancelled).toBe(1);
    expect(s.mostCancelled).toEqual({ subject: 'Dansk', count: 1 });
  });

  it('finds the busiest week, top subject, room and teacher', () => {
    const s = lessonStats(lessons, now);
    expect(s.busiestWeek).toEqual({ year: 2026, week: 45, count: 3 });
    expect(s.topSubject).toEqual({ subject: 'Matematik', count: 3, hours: 5 });
    expect(s.topRoom).toEqual({ room: '21', count: 3 });
    expect(s.topTeacher).toEqual({ name: 'Lene Madsen', count: 4 });
  });

  it('ranks subjects and counts days, mornings, weekdays and months', () => {
    const s = lessonStats(lessons, now);
    expect(s.topSubjects).toEqual([
      { subject: 'Matematik', count: 3, hours: 5 },
      { subject: 'Dansk', count: 1, hours: 2 },
    ]);
    expect(s.topTeachers).toEqual([{ name: 'Lene Madsen', count: 4 }]);
    expect(s).toMatchObject({ changed: 1, cancelledHours: 2, early: 4, days: 4, subjectCount: 2, teacherCount: 1, roomCount: 2 });
    expect(s.longestDay).toEqual({ date: '2026-11-02', count: 1, from: '08:00', to: '09:30' });
    expect(s.weekdays).toEqual([2, 3, 0, 2, 0]);
    expect(s.months).toEqual([{ year: 2026, month: 10, hours: 6, held: 4 }]);
  });

  it('picks the day with the most lessons as the longest', () => {
    const s = lessonStats(
      [
        lesson({ start: '2026-11-02T08:00:00', end: '2026-11-02T09:30:00' }),
        lesson({ start: '2026-11-03T08:00:00', end: '2026-11-03T09:30:00' }),
        lesson({ start: '2026-11-03T13:00:00', end: '2026-11-03T15:30:00' }),
      ],
      now,
    );
    expect(s.longestDay).toEqual({ date: '2026-11-03', count: 2, from: '08:00', to: '15:30' });
  });

  it('gives a Lectio type from the whole year, not just absence', () => {
    const s = lessonStats(lessons, now);
    const plain = { ...s, held: 100, early: 0, topSubject: null, roomCount: 3, cancelled: 0, longestDay: null, sleepIns: 0, gapHours: 0 };
    expect(persona({ lessons: s, absencePercent: null }).id).toBe('specialist');
    expect(persona({ lessons: plain, absencePercent: 1.5 }).id).toBe('loyal');
    expect(persona({ lessons: { ...plain, early: 70 }, absencePercent: 1.5 }).id).toBe('early');
    expect(persona({ lessons: plain, absencePercent: null }).id).toBe('allround');
    // Lots of messages beats good attendance, which then shows as a trait.
    const messages = { threads: 140, received: 120, started: 20, unread: 0, attachments: 0, senders: 30, topSender: null, busiestMonth: null };
    const p = persona({ lessons: plain, absencePercent: 2, messages });
    expect(p.id).toBe('social');
    expect(p.traits).toContain('Den trofaste');
  });

  it('finds gaps, lie-ins, early finishes and the latest end', () => {
    const s = lessonStats(
      [
        lesson({ start: '2026-11-02T08:00:00', end: '2026-11-02T09:30:00', status: 'cancelled' }),
        lesson({ start: '2026-11-02T09:40:00', end: '2026-11-02T11:10:00' }),
        lesson({ start: '2026-11-02T13:10:00', end: '2026-11-02T14:40:00' }),
        lesson({ start: '2026-11-03T08:00:00', end: '2026-11-03T11:30:00' }),
        lesson({ start: '2026-11-04T14:00:00', end: '2026-11-04T16:15:00' }),
      ],
      now,
    );
    expect(s).toMatchObject({ gaps: 1, gapHours: 2, sleepIns: 1, earlyFinishes: 1 });
    expect(s.latestEnd).toEqual({ date: '2026-11-04', time: '16:15' });
    expect(s.dayList).toEqual(['2026-11-02', '2026-11-03', '2026-11-04']);
    expect(s.months).toEqual([{ year: 2026, month: 10, hours: 9, held: 4 }]);
  });

  it('returns nulls without lessons', () => {
    const s = lessonStats([], now);
    expect(s).toMatchObject({ held: 0, hours: 0, cancelled: 0, mostCancelled: null, busiestWeek: null, topSubject: null, topRoom: null });
  });
});

describe('weeks', () => {
  it('lists the school year weeks from August up to now', () => {
    const weeks = schoolYearWeeks(2026, new Date('2026-08-20T10:00:00'));
    expect(weeks[0]).toEqual({ week: 31, year: 2026 }); // the week of 1 August 2026 (a Saturday)
    expect(weeks.at(-1)).toEqual({ week: 34, year: 2026 });
  });

  it('stops at the end of July for a past year', () => {
    const weeks = schoolYearWeeks(2024, new Date('2026-11-27'));
    expect(weeks.at(-1)).toEqual({ week: 31, year: 2025 });
    expect(weeks.length).toBe(53);
  });

  it('knows finished weeks', () => {
    expect(weekFinished({ week: 48, year: 2026 }, new Date('2026-11-27'))).toBe(false);
    expect(weekFinished({ week: 47, year: 2026 }, new Date('2026-11-27'))).toBe(true);
  });

  it('keeps only lessons inside the week', () => {
    const raw = [{ start: '2026-11-23T08:00:00' }, { start: '2026-11-30T08:00:00' }] as RawLesson[];
    expect(inWeek(raw, { week: 48, year: 2026 })).toHaveLength(1);
  });
});

describe('assignments and absence', () => {
  it('counts handed-in assignments and their elevtimer in the year', () => {
    const items = [
      { statusKind: 'delivered' as const, deadline: new Date('2026-09-01'), studentTime: '4,00' },
      { statusKind: 'delivered' as const, deadline: new Date('2026-10-01'), studentTime: '1,5' },
      { statusKind: 'missing' as const, deadline: new Date('2026-10-02'), studentTime: '3,00' },
      { statusKind: 'delivered' as const, deadline: new Date('2026-05-01'), studentTime: '9,00' }, // last year
    ];
    expect(assignmentStats(items, 2026)).toEqual({ delivered: 2, total: 3, hours: 5.5 });
  });

  it('parses hours', () => {
    expect(parseHours('4,00')).toBe(4);
    expect(parseHours('')).toBe(0);
  });

  it('takes the first percentage total', () => {
    expect(absenceStat({ totals: [{ value: '12', label: 'Moduler' }, { value: '6,9%', label: 'Fravær' }] })).toEqual({ label: 'Fravær', value: '6,9%', percent: 6.9 });
    expect(absenceStat({ totals: [] })).toBeNull();
  });
});

const absRow = (date: string, amount = 'Modul 100%', hold = '3a Ma', href = date): AbsenceRow => ({
  week: '',
  lesson: { href, date, module: '1. modul', room: '', status: 'normal', holds: [hold], teachers: [], title: '' },
  lessonText: date,
  amount,
  registered: '',
  registeredBy: '',
  remark: '',
  cause: '',
  comment: '',
  edit: null,
});

describe('absence over time', () => {
  it('reads the day of a registration in the school year', () => {
    expect(absenceDay('ma 28/9', 2026)).toBe('2026-09-28');
    expect(absenceDay('ti 12/1', 2026)).toBe('2027-01-12');
    expect(absenceDay('noget andet', 2026)).toBeNull();
  });

  it('finds the streak, the best month and the biggest drop', () => {
    const days = ['2026-09-01', '2026-09-02', '2026-09-03', '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07'];
    const months = [
      { year: 2026, month: 8, hours: 30, held: 20 },
      { year: 2026, month: 9, hours: 30, held: 20 },
    ];
    const t = absenceTimeline(
      [absRow('on 2/9'), absRow('on 2/9', 'Modul 50%', '3a Da', 'x'), absRow('on 2/9'), absRow('to 1/10', 'Modul 100%', '3a Da', 'y')],
      { months, dayList: days },
      2026,
    )!;
    expect(t.months).toEqual([
      { year: 2026, month: 8, missed: 1.5, held: 20, percent: 7.5 },
      { year: 2026, month: 9, missed: 1, held: 20, percent: 5 },
    ]);
    expect(t.best).toEqual({ year: 2026, month: 9, percent: 5 });
    expect(t.drop).toEqual({ year: 2026, month: 9, from: 7.5, to: 5 });
    expect(t.streak).toEqual({ days: 4, from: '2026-10-02', to: '2026-10-07' });
    expect(t.currentStreak).toBe(4);
    expect(t.cleanDays).toBe(6);
    expect(t.mostMissed).toEqual({ subject: 'Dansk', missed: 1.5 });
  });
});

describe('messages', () => {
  const now = new Date('2027-05-12T12:00:00'); // a Wednesday
  const row = (starter: string, changed: string, over: Partial<MessageRowLite> = {}): MessageRowLite => ({ starter, sender: starter, changed, unread: false, attachment: false, ...over });

  it('parses the dates of the list', () => {
    expect(parseListDate('12/5-2025', now)).toEqual(new Date(2025, 4, 12));
    expect(parseListDate('3/2', now)).toEqual(new Date(2027, 1, 3));
    expect(parseListDate('20/12', now)).toEqual(new Date(2026, 11, 20));
    expect(parseListDate('14:05', now)).toEqual(new Date(2027, 4, 12));
    expect(parseListDate('ma 10:12', now)).toEqual(new Date(2027, 4, 10));
    expect(parseListDate('i går', now)).toEqual(new Date(2027, 4, 11));
    expect(parseListDate('', now)).toBeNull();
  });

  it('counts threads of the year and who started them', () => {
    const inbox = [
      row('Lene Madsen (lm)', '3/2', { unread: true }),
      row('Lene Madsen (lm)', '20/12'),
      row('Ole Hansen', '1/10', { attachment: true }),
      row('Mig Selv', '2/10'),
      row('Lene Madsen (lm)', '12/5-2025'), // last year
    ];
    const own = [row('Mig Selv', '2/10'), row('Mig Selv', '1/3-2026')];
    expect(messageStats(inbox, own, 2026, now)).toEqual({
      threads: 4,
      received: 3,
      started: 1,
      unread: 1,
      attachments: 1,
      senders: 2,
      topSender: { name: 'Lene Madsen', count: 2 },
      busiestMonth: { year: 2026, month: 9, count: 2 },
    });
  });

  it("doesn't guess received threads without own messages", () => {
    expect(messageStats([row('Ole', '1/10')], [], 2026, now).received).toBeNull();
  });
});

describe('season', () => {
  it('is May', () => {
    expect(isWrappedSeason(new Date('2027-05-14'))).toBe(true);
    expect(isWrappedSeason(new Date('2027-06-01'))).toBe(false);
  });
});
