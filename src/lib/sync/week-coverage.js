import { lessonToEvent } from './events.js';

/**
 * Downstream consumers may replace data only for dates they actually read.
 * An explicit empty lesson array is valid; absent or partial input is not.
 * @param {import('./read').Week | undefined | null} week
 * @param {string[]} [expectedDates]
 * @returns {week is import('./read').Week & { lessons: import('./store').Lesson[] }}
 */
export function hasCompleteWeek(week, expectedDates) {
  if (!week || week.error || !Array.isArray(week.dates) || !week.dates.length || !Array.isArray(week.lessons)) return false;
  const dates = new Set(week.dates);
  if (dates.size !== week.dates.length || week.dates.some(d => {
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return true;
    const parsed = new Date(d + 'T00:00:00Z');
    return !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== d;
  })) return false;
  if (expectedDates && (dates.size !== expectedDates.length || expectedDates.some(d => !dates.has(d)))) return false;
  return week.lessons.every((lesson) => {
    if (typeof lesson?.start !== 'string' || typeof lesson?.end !== 'string') return false;
    const event = lessonToEvent(lesson);
    return !!event && dates.has(event.date);
  });
}
