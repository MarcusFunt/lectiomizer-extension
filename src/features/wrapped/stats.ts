// "Lectio Wrapped": pure counting over data the readers already give us
// (schedule weeks, the assignment list and the absence totals). Nothing here
// guesses – a stat is null when the data doesn't support it.
import { isoWeek } from '@/lib/lectio/readers/schedule.js';
import { splitPerson, subjectName, type LessonStatus, type RawLesson } from '@/features/schedule/lessons';
import type { AssignmentItem } from '@/features/assignments/model';
import { parseAmount, parsePercent, type AbsenceData, type AbsenceRow } from '@/features/absence/absence-utils';
import { addDays, mondayOf, weekOf, type WeekRef } from '@/features/schedule/week';

/** What we keep of a lesson (small enough to store a whole year locally). */
export interface SlimLesson {
  id: string;
  start: string;
  end: string;
  status: LessonStatus;
  title: string;
  holds: string[];
  teachers: string[];
  rooms: string[];
}

export const slim = (l: RawLesson): SlimLesson => ({
  id: l.id,
  start: l.start,
  end: l.end,
  status: l.status,
  title: l.title,
  holds: l.holds || [],
  teachers: l.teachers || [],
  rooms: l.rooms || [],
});

/** Lessons that really fall in the given week (Lectio answers weeks outside the school year with another week). */
export function inWeek(lessons: RawLesson[], ref: WeekRef, schoolYear?: number): RawLesson[] {
  const from = Math.max(mondayOf(ref).getTime(), schoolYear === undefined ? -Infinity : new Date(schoolYear, 7, 1).getTime());
  const to = Math.min(addDays(mondayOf(ref), 7).getTime(), schoolYear === undefined ? Infinity : new Date(schoolYear + 1, 7, 1).getTime());
  return lessons.filter((l) => {
    const t = new Date(l.start).getTime();
    return t >= from && t < to;
  });
}

/** ISO weeks of a school year (August–July) up to and including `now`'s week. */
export function schoolYearWeeks(year: number, now = new Date()): WeekRef[] {
  const first = mondayOf(weekOf(new Date(year, 7, 1)));
  const end = Math.min(new Date(year + 1, 6, 31).getTime(), now.getTime());
  const out: WeekRef[] = [];
  for (let d = first; d.getTime() <= end; d = addDays(d, 7)) out.push(weekOf(d));
  return out;
}

/** A week is finished when it ended before `now`. Lectio can still correct it later. */
export const weekFinished = (ref: WeekRef, now = new Date()) => addDays(mondayOf(ref), 7).getTime() <= now.getTime();

function top(counts: Map<string, number>): { key: string; count: number } | null {
  let best: { key: string; count: number } | null = null;
  for (const [key, count] of counts) if (!best || count > best.count || (count === best.count && key.localeCompare(best.key, 'da') < 0)) best = { key, count };
  return best;
}

const bump = (m: Map<string, number>, key: string, by = 1) => m.set(key, (m.get(key) || 0) + by);

export interface LessonStats {
  /** Lessons held so far (not cancelled, already over). */
  held: number;
  /** Hours spent in those lessons. */
  hours: number;
  cancelled: number;
  mostCancelled: { subject: string; count: number } | null;
  busiestWeek: { week: number; year: number; count: number } | null;
  topSubject: { subject: string; count: number; hours: number } | null;
  topRoom: { room: string; count: number } | null;
  topTeacher: { name: string; count: number } | null;
  /** Held lessons Lectio marked as changed. */
  changed: number;
  /** Hours that were cancelled. */
  cancelledHours: number;
  /** Up to five subjects with the most hours. */
  topSubjects: { subject: string; count: number; hours: number }[];
  /** Up to three teachers seen most often. */
  topTeachers: { name: string; count: number }[];
  subjectCount: number;
  teacherCount: number;
  roomCount: number;
  /** Held lessons that started before 9:00. */
  early: number;
  /** Days with at least one held lesson. */
  days: number;
  /** The day with the most held lessons. */
  longestDay: { date: string; count: number; from: string; to: string } | null;
  /** Hours per weekday, Monday first (Saturday/Sunday left out). */
  weekdays: number[];
  /** Hours and held lessons per calendar month, in order. */
  months: { year: number; month: number; hours: number; held: number }[];
  /** Every day with a held lesson ("2026-11-02"), in order. */
  dayList: string[];
  /** Gaps of 45 minutes or more between two lessons on the same day. */
  gaps: number;
  /** Hours spent in those gaps. */
  gapHours: number;
  /** Days whose first lesson was cancelled – a free lie-in. */
  sleepIns: number;
  /** Days whose last lesson ended by 12:00. */
  earlyFinishes: number;
  /** The latest a lesson ended. */
  latestEnd: { date: string; time: string } | null;
}

export function lessonStats(lessons: SlimLesson[], now = new Date()): LessonStats {
  const seen = new Set<string>();
  let held = 0;
  let minutes = 0;
  let cancelled = 0;
  const cancelledBy = new Map<string, number>();
  const perWeek = new Map<string, number>();
  const subjects = new Map<string, number>();
  const subjectMinutes = new Map<string, number>();
  const rooms = new Map<string, number>();
  const teachers = new Map<string, number>();
  let changed = 0;
  let cancelledMinutes = 0;
  let early = 0;
  const perDay = new Map<string, { count: number; from: number; to: number }>();
  const weekdayMinutes = [0, 0, 0, 0, 0];
  const monthMinutes = new Map<string, number>();
  const monthHeld = new Map<string, number>();
  // Every lesson of the day (held or cancelled) for gaps and lie-ins.
  const dayLessons = new Map<string, { from: number; to: number; cancelled: boolean }[]>();
  let latest: { at: number; minutes: number } | null = null;
  for (const l of lessons) {
    const key = l.id || `${l.start}|${l.holds.join()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Only teaching: modules with a team (events like "Studietur" have none).
    if (!l.holds.length) continue;
    const start = new Date(l.start);
    const end = new Date(l.end);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end.getTime() > now.getTime()) continue;
    const subject = subjectName(l.holds[0]);
    const dk = dayKey(start);
    if (!dayLessons.has(dk)) dayLessons.set(dk, []);
    dayLessons.get(dk)!.push({ from: start.getTime(), to: end.getTime(), cancelled: l.status === 'cancelled' });
    if (l.status === 'cancelled') {
      cancelled++;
      bump(cancelledBy, subject);
      cancelledMinutes += Math.max(0, (end.getTime() - start.getTime()) / 60_000);
      continue;
    }
    held++;
    if (l.status === 'changed') changed++;
    const length = Math.max(0, (end.getTime() - start.getTime()) / 60_000);
    minutes += length;
    if (start.getHours() < 9) early++;
    const day = dayKey(start);
    const d = perDay.get(day);
    if (d) {
      d.count++;
      d.from = Math.min(d.from, start.getTime());
      d.to = Math.max(d.to, end.getTime());
    } else perDay.set(day, { count: 1, from: start.getTime(), to: end.getTime() });
    const weekday = (start.getDay() + 6) % 7;
    if (weekday < 5) weekdayMinutes[weekday] += length;
    const monthKey = `${start.getFullYear()}-${String(start.getMonth()).padStart(2, '0')}`;
    bump(monthMinutes, monthKey, length);
    bump(monthHeld, monthKey);
    const endMinutes = end.getHours() * 60 + end.getMinutes();
    if (!latest || endMinutes > latest.minutes || (endMinutes === latest.minutes && end.getTime() < latest.at)) latest = { at: end.getTime(), minutes: endMinutes };
    const { week, year } = isoWeek(start);
    bump(perWeek, `${year}-${String(week).padStart(2, '0')}`);
    bump(subjects, subject);
    bump(subjectMinutes, subject, length);
    if (l.rooms[0]) bump(rooms, l.rooms[0]);
    for (const t of l.teachers) bump(teachers, t);
  }
  const week = top(perWeek);
  const subject = top(subjects);
  const cancelledTop = top(cancelledBy);
  const room = top(rooms);
  const teacher = top(teachers);
  let longest: [string, { count: number; from: number; to: number }] | null = null;
  for (const entry of perDay) {
    const [key, d] = entry;
    if (!longest || d.count > longest[1].count || (d.count === longest[1].count && (d.to - d.from > longest[1].to - longest[1].from || (d.to - d.from === longest[1].to - longest[1].from && key < longest[0]))))
      longest = entry;
  }
  let gaps = 0;
  let gapMinutes = 0;
  let sleepIns = 0;
  let earlyFinishes = 0;
  for (const list of dayLessons.values()) {
    list.sort((a, b) => a.from - b.from);
    if (list[0].cancelled && list.some((x) => !x.cancelled)) sleepIns++;
    const heldToday = list.filter((x) => !x.cancelled);
    if (!heldToday.length) continue;
    let reach = heldToday[0].to;
    for (const x of heldToday.slice(1)) {
      const gap = (x.from - reach) / 60_000;
      if (gap >= 45) {
        gaps++;
        gapMinutes += gap;
      }
      reach = Math.max(reach, x.to);
    }
    const last = new Date(reach);
    if (last.getHours() * 60 + last.getMinutes() <= 12 * 60) earlyFinishes++;
  }
  const latestEnd = latest as { at: number; minutes: number } | null;
  return {
    held,
    hours: Math.round(minutes / 60),
    cancelled,
    mostCancelled: cancelledTop ? { subject: cancelledTop.key, count: cancelledTop.count } : null,
    busiestWeek: week ? { year: +week.key.slice(0, 4), week: +week.key.slice(5), count: week.count } : null,
    topSubject: subject ? { subject: subject.key, count: subject.count, hours: Math.round((subjectMinutes.get(subject.key) || 0) / 60) } : null,
    topRoom: room ? { room: room.key, count: room.count } : null,
    topTeacher: teacher ? { name: splitPerson(teacher.key).name, count: teacher.count } : null,
    changed,
    cancelledHours: Math.round(cancelledMinutes / 60),
    topSubjects: ranked(subjectMinutes)
      .slice(0, 5)
      .map(({ key, count }) => ({ subject: key, count: subjects.get(key) || 0, hours: Math.round(count / 60) })),
    topTeachers: ranked(teachers)
      .slice(0, 3)
      .map(({ key, count }) => ({ name: splitPerson(key).name, count })),
    subjectCount: subjects.size,
    teacherCount: teachers.size,
    roomCount: rooms.size,
    early,
    days: perDay.size,
    longestDay: longest ? { date: longest[0], count: longest[1].count, from: hhmm(new Date(longest[1].from)), to: hhmm(new Date(longest[1].to)) } : null,
    weekdays: weekdayMinutes.map((m) => Math.round(m / 60)),
    months: [...monthMinutes]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, m]) => ({ year: +key.slice(0, 4), month: +key.slice(5), hours: Math.round(m / 60), held: monthHeld.get(key) || 0 })),
    dayList: [...perDay.keys()].sort(),
    gaps,
    gapHours: Math.round(gapMinutes / 60),
    sleepIns,
    earlyFinishes,
    latestEnd: latestEnd ? { date: dayKey(new Date(latestEnd.at)), time: hhmm(new Date(latestEnd.at)) } : null,
  };
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const hhmm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

/** Highest count first, ties alphabetically. */
function ranked(counts: Map<string, number>): { key: string; count: number }[] {
  return [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'da'));
}

// ------------------------------------------------------------ absence over time

export interface AbsenceTimeline {
  /** Absence per month the student had lessons in (modules missed / modules held). */
  months: { year: number; month: number; missed: number; held: number; percent: number }[];
  /** The month with the least absence (at least 10 lessons held). */
  best: { year: number; month: number; percent: number } | null;
  /** The biggest fall in absence from one month to the next. */
  drop: { year: number; month: number; from: number; to: number } | null;
  /** Most school days in a row without any absence. */
  streak: { days: number; from: string; to: string } | null;
  /** School days in a row without absence up to the last school day. */
  currentStreak: number;
  /** School days with no absence at all. */
  cleanDays: number;
  /** The subject with the most modules missed. */
  mostMissed: { subject: string; missed: number } | null;
}

/** "ma 28/9" in the school year starting August `year` → "2026-09-28". */
export function absenceDay(text: string, year: number): string | null {
  const m = (text || '').match(/(\d{1,2})\/(\d{1,2})(?:[-\s](\d{4}))?/);
  if (!m) return null;
  const day = +m[1];
  const month = +m[2];
  if (!day || month < 1 || month > 12) return null;
  const y = m[3] ? +m[3] : month >= 8 ? year : year + 1;
  return `${y}-${pad2(month)}-${pad2(day)}`;
}

/** Absence registrations (both of Lectio's tables) set against the school days in `s`. */
export function absenceTimeline(rows: AbsenceRow[], s: Pick<LessonStats, 'months' | 'dayList'>, year: number): AbsenceTimeline | null {
  if (!s.dayList.length) return null;
  const seen = new Set<string>();
  const missedByDay = new Map<string, number>();
  const missedByMonth = new Map<string, number>();
  const missedBySubject = new Map<string, number>();
  for (const row of rows) {
    const key = row.lesson?.href || `${row.week}|${row.lessonText}|${row.amount}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const day = absenceDay(row.lesson?.date || row.lessonText, year);
    if (!day) continue;
    const { percent } = parseAmount(row.amount);
    const share = (percent ?? 100) / 100;
    if (share <= 0) continue;
    bump(missedByDay, day, share);
    bump(missedByMonth, `${day.slice(0, 4)}-${pad2(+day.slice(5, 7) - 1)}`, share);
    const hold = row.lesson?.holds[0];
    if (hold) bump(missedBySubject, subjectName(hold), share);
  }

  const months = s.months
    .filter((m) => m.held > 0)
    .map((m) => {
      const missed = Math.round((missedByMonth.get(`${m.year}-${pad2(m.month)}`) || 0) * 10) / 10;
      // Lectio counts absent lessons as held; ours only has the lessons that took place.
      const held = Math.max(m.held, missed);
      return { year: m.year, month: m.month, missed, held, percent: Math.round((missed / held) * 1000) / 10 };
    });
  let best: AbsenceTimeline['best'] = null;
  for (const m of months) if (m.held >= 10 && (!best || m.percent < best.percent)) best = { year: m.year, month: m.month, percent: m.percent };
  let drop: AbsenceTimeline['drop'] = null;
  for (let i = 1; i < months.length; i++) {
    const a = months[i - 1];
    const b = months[i];
    if (a.held < 10 || b.held < 10) continue;
    const by = a.percent - b.percent;
    if (by > 0 && (!drop || by > drop.from - drop.to)) drop = { year: b.year, month: b.month, from: a.percent, to: b.percent };
  }

  let streak: AbsenceTimeline['streak'] = null;
  let run = 0;
  let runFrom = '';
  let cleanDays = 0;
  for (const day of s.dayList) {
    if (missedByDay.has(day)) {
      run = 0;
      continue;
    }
    cleanDays++;
    if (run === 0) runFrom = day;
    run++;
    if (!streak || run > streak.days) streak = { days: run, from: runFrom, to: day };
  }
  const subject = top(missedBySubject);
  return {
    months,
    best,
    drop,
    streak,
    currentStreak: run,
    cleanDays,
    mostMissed: subject ? { subject: subject.key, missed: Math.round(subject.count * 10) / 10 } : null,
  };
}

// ------------------------------------------------------------ messages

/** The bits of a beskeder2.aspx list row we count. */
export interface MessageRowLite {
  starter: string;
  sender: string;
  changed: string;
  unread: boolean;
  attachment: boolean;
}

export interface MessageStats {
  /** Threads with activity in the school year. */
  threads: number;
  /** Of those, started by someone else (null when we can't tell who the student is). */
  received: number | null;
  /** Threads started by the student with activity in the school year. */
  started: number;
  unread: number;
  attachments: number;
  /** Different people who started a thread with the student. */
  senders: number | null;
  /** Who started the most threads with the student. */
  topSender: { name: string; count: number } | null;
  /** The month with the most threads. */
  busiestMonth: { year: number; month: number; count: number } | null;
}

const WEEKDAY_SHORT = ['sø', 'ma', 'ti', 'on', 'to', 'fr', 'lø'];

/** Lectio's "Ændret" column: "14:05", "i går", "ti 10:12", "12/5", "12/5-2025 08:00" → Date (or null). */
export function parseListDate(value: string, now = new Date()): Date | null {
  const v = (value || '').trim().toLocaleLowerCase('da');
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let m = v.match(/(\d{1,2})\/(\d{1,2})-(\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  m = v.match(/(\d{1,2})\/(\d{1,2})/);
  if (m) {
    const d = new Date(now.getFullYear(), +m[2] - 1, +m[1]);
    if (d.getTime() > today.getTime()) d.setFullYear(d.getFullYear() - 1);
    return d;
  }
  if (/^i dag/.test(v) || /^\d{1,2}[:.]\d{2}$/.test(v)) return today;
  if (/^i går/.test(v)) return addDays(today, -1);
  const w = WEEKDAY_SHORT.indexOf(v.slice(0, 2));
  if (w >= 0 && /^[a-zæøå]{2,7}\.?(\s|$)/.test(v)) {
    const back = (today.getDay() - w + 7) % 7;
    return addDays(today, -back);
  }
  return null;
}

const personKey = (value: string) =>
  splitPerson(value || '')
    .name.toLocaleLowerCase('da')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * `inbox`: the newest-threads list; `own`: "Egne beskeder" (threads the student
 * started) – its most common starter is the student, which tells us who the
 * other threads came from.
 */
export function messageStats(inbox: MessageRowLite[], own: MessageRowLite[], year: number, now = new Date()): MessageStats {
  const from = new Date(year, 7, 1).getTime();
  const to = new Date(year + 1, 7, 1).getTime();
  const inYear = (r: MessageRowLite) => {
    const d = parseListDate(r.changed, now);
    return !!d && d.getTime() >= from && d.getTime() < to;
  };
  const threads = inbox.filter(inYear);
  const mine = own.filter(inYear);
  const starters = new Map<string, number>();
  for (const r of own) {
    const key = personKey(r.starter);
    if (key) bump(starters, key);
  }
  const me = top(starters)?.key ?? null;
  const senders = new Map<string, number>();
  const display = new Map<string, string>();
  let received = 0;
  let completeStarters = true;
  const perMonth = new Map<string, number>();
  for (const r of threads) {
    const who = r.starter;
    const key = personKey(who);
    if (!key) completeStarters = false;
    if (me && key !== me && key) {
      received++;
      bump(senders, key);
      if (!display.has(key)) display.set(key, splitPerson(who).name);
    }
    const d = parseListDate(r.changed, now);
    if (d) bump(perMonth, `${d.getFullYear()}-${pad2(d.getMonth())}`);
  }
  const sender = top(senders);
  const month = top(perMonth);
  return {
    threads: threads.length,
    received: me && completeStarters ? received : null,
    started: mine.length,
    unread: threads.filter((r) => r.unread).length,
    attachments: threads.filter((r) => r.attachment).length,
    senders: me && completeStarters ? senders.size : null,
    topSender: me && completeStarters && sender ? { name: display.get(sender.key) || sender.key, count: sender.count } : null,
    busiestMonth: month ? { year: +month.key.slice(0, 4), month: +month.key.slice(5), count: month.count } : null,
  };
}

// ------------------------------------------------------------ Lectio type

export type PersonaId =
  | 'loyal'
  | 'streak'
  | 'early'
  | 'specialist'
  | 'explorer'
  | 'unlucky'
  | 'marathon'
  | 'social'
  | 'deliverer'
  | 'comeback'
  | 'gaps'
  | 'sleeper'
  | 'allround';

export interface Persona {
  id: PersonaId;
  title: string;
  text: string;
  /** Up to two other types that also fit well. */
  traits: string[];
}

export interface PersonaInput {
  lessons: LessonStats;
  absencePercent: number | null;
  tasks?: AssignmentStats | null;
  messages?: MessageStats | null;
  timeline?: AbsenceTimeline | null;
}

const clamp = (n: number) => Math.max(0, Math.min(1.5, n));

/**
 * A playful "Lectio type": every type gets a score from the whole year
 * (schedule, absence, messages, assignments), and the best fit wins. Absence
 * is only one of many signals.
 */
export function persona(input: PersonaInput): Persona {
  const { lessons: s, absencePercent: away, tasks, messages, timeline } = input;
  const scheduled = s.held + s.cancelled;
  const topShare = s.topSubject && s.held ? s.topSubject.count / s.held : 0;
  const enough = s.held >= 50;
  const candidates: { id: PersonaId; title: string; text: string; score: number }[] = [];
  const add = (id: PersonaId, title: string, text: string, score: number) => {
    if (score > 0) candidates.push({ id, title, text, score: clamp(score) });
  };

  if (enough && away !== null && away < 4) add('loyal', 'Den trofaste', 'Du var der næsten hver gang. Lærerne kan regne med dig.', 0.5 + (4 - away) / 10);
  if (timeline?.streak && timeline.streak.days >= 15)
    add('streak', 'Streak-mesteren', `${timeline.streak.days} skoledage i træk uden fravær. Den streak skal forsvares!`, timeline.streak.days / 50);
  if (enough && s.early / s.held >= 0.35) add('early', 'Morgenfuglen', `${Math.round((s.early / s.held) * 100)} % af dine moduler startede før kl. 9. Kaffen har arbejdet hårdt.`, (s.early / s.held - 0.2) * 2.2);
  if (s.topSubject && topShare >= 0.2) add('specialist', 'Specialisten', `${s.topSubject.subject} fyldte ${Math.round(topShare * 100)} % af dit skema.`, (topShare - 0.15) * 5);
  if (s.roomCount >= 15) add('explorer', 'Opdagelsesrejsende', `Du har været i ${s.roomCount} forskellige lokaler. Du kender skolen ud og ind.`, s.roomCount / 35);
  if (scheduled >= 50 && s.cancelled / scheduled >= 0.04)
    add('unlucky', 'Aflysningsmagneten', `${Math.round((s.cancelled / scheduled) * 100)} % af dine moduler blev aflyst. Held eller uheld?`, (s.cancelled / scheduled) * 9);
  if (s.sleepIns >= 5) add('sleeper', 'Sovemorgen-samleren', `${s.sleepIns} gange blev dagens første modul aflyst. Dynen sagde tak.`, s.sleepIns / 18);
  if (s.longestDay && s.longestDay.count >= 5) add('marathon', 'Maratonløberen', `${s.longestDay.count} moduler på én dag – du kan klare hvad som helst.`, (s.longestDay.count - 4) / 3);
  if (s.gapHours >= 20) add('gaps', 'Fritimeeksperten', `${s.gapHours} timer i huller mellem modulerne. Kantinen kender dit navn.`, s.gapHours / 70);
  if (messages && messages.threads >= 30) {
    const people = messages.senders ? ` fra ${messages.senders} forskellige` : '';
    add('social', 'Postkassen', `${messages.threads} beskedtråde${people}. Der sker altid noget i din indbakke.`, messages.threads / 120 + messages.started / 40);
  }
  if (tasks && tasks.total >= 8 && tasks.delivered === tasks.total)
    add('deliverer', 'Afleveringsmaskinen', `Alle ${tasks.total} opgaver afleveret – ${fmtNumber(tasks.hours)} elevtimer klaret.`, 0.75 + tasks.total / 80);
  if (timeline?.drop && timeline.drop.from - timeline.drop.to >= 4)
    add('comeback', 'Comebacket', `Dit fravær faldt fra ${fmtNumber(timeline.drop.from)} % til ${fmtNumber(timeline.drop.to)} % på en måned. Sikke en vending!`, (timeline.drop.from - timeline.drop.to) / 10);

  candidates.sort((a, b) => b.score - a.score);
  const [best, ...rest] = candidates;
  const traits = rest.filter((c) => c.score >= 0.45).slice(0, 2).map((c) => c.title);
  if (!best || best.score < 0.4)
    return { id: 'allround', title: 'Allrounderen', text: `${s.subjectCount} fag, ${s.teacherCount} lærere – du har prøvet lidt af det hele.`, traits: candidates.slice(0, 2).map((c) => c.title) };
  return { id: best.id, title: best.title, text: best.text, traits };
}

/** Lectio Wrapped is offered on the front page in May, when the school year is almost over. */
export const isWrappedSeason = (now = new Date()) => now.getMonth() === 4;

/** "4,00" → 4, "1,5 timer" → 1.5, "" → 0 */
export function parseHours(value: string | null | undefined): number {
  const m = String(value || '').match(/(\d+(?:[.,]\d+)?)/);
  const n = m ? Number(m[1].replace(',', '.')) : 0;
  return Number.isFinite(n) ? n : 0;
}

export interface AssignmentStats {
  delivered: number;
  total: number;
  /** Elevtimer of the handed-in assignments. */
  hours: number;
}

/** Assignments of the school year (by deadline; ones without a deadline count as this year). */
export function assignmentStats(items: Pick<AssignmentItem, 'statusKind' | 'deadline' | 'studentTime'>[], year: number): AssignmentStats {
  const inYear = items.filter((a) => {
    if (!a.deadline) return true;
    const d = a.deadline;
    return (d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1) === year;
  });
  const delivered = inYear.filter((a) => a.statusKind === 'delivered');
  const hours = delivered.reduce((sum, a) => sum + parseHours(a.studentTime), 0);
  return { delivered: delivered.length, total: inYear.length, hours: Math.round(hours * 10) / 10 };
}

/** Lectio's first absence total that is a percentage ("Fravær for moduler"). */
export function absenceStat(data: Pick<AbsenceData, 'totals'> | undefined): { label: string; value: string; percent: number } | null {
  for (const t of data?.totals || []) {
    const percent = parsePercent(t.value);
    if (percent !== null) return { label: t.label, value: t.value, percent };
  }
  return null;
}

/** Danish number: 1234.5 → "1.234,5". */
export const fmtNumber = (n: number) => n.toLocaleString('da-DK', { maximumFractionDigits: 1 });
