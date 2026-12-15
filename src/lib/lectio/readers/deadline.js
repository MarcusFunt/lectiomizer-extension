export const ASSIGNMENT_TIME_ZONE = 'Europe/Copenhagen';
const options = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };
const danishClock = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: ASSIGNMENT_TIME_ZONE });
const utcClock = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' });

/** Lectio's timezone-less assignment times are Danish civil time, not device time. */
export function parseAssignmentDeadline(value) {
  const match = String(value ?? '').match(/(?:^|[^\d])(\d{1,2})\/(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])/);
  if (!match) return null;
  const [day, month, year, hour, minute, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  if (year < 2000 || year > 2099 || hour > 23 || minute > 59 || seconds > 59) return null;
  const wall = new Date(Date.UTC(year, month - 1, day, hour, minute, seconds));
  if (wall.getUTCMonth() !== month - 1 || wall.getUTCDate() !== day) return null;
  // Modern Denmark uses UTC+01 and UTC+02. A clock-change time can have either
  // zero or two matches, neither giving a reliable instant.
  const text = utcClock.format(wall);
  const candidates = [1, 2].map((h) => new Date(wall.getTime() - h * 3_600_000))
    .filter((date) => danishClock.format(date) === text);
  return candidates.length === 1 ? candidates[0] : null;
}
