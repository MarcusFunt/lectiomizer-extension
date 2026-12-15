// Reads a SkemaNy.aspx week into plain lessons for the calendar sync. Each
// brick's tooltip carries the full date and time; the brick itself carries the
// lesson link and status classes.
import { ReaderError, parseTooltip, readLesson } from './util.js';

export { parseTooltip };

const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utcDay = (y, m, d) => new Date(Date.UTC(y, m, d));

// ISO 8601 week of a local date, plus the seven dates it covers.
export function isoWeek(date) {
  const day = utcDay(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = day.getUTCDay() || 7;
  const thursday = utcDay(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 4 - weekday);
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(((thursday - utcDay(year, 0, 1)) / 86400000 + 1) / 7);
  const dates = Array.from({ length: 7 }, (_, i) => isoDate(utcDay(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - weekday + 1 + i)));
  return { week, year, dates };
}

export function weeksFrom(date, count) {
  return Array.from({ length: count }, (_, i) => isoWeek(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7 * i)));
}

// Lectio addresses a week as ?week=WWYYYY, e.g. week=412026.
export function weekUrl(scheduleHref, { week, year }) {
  const url = new URL(scheduleHref);
  url.searchParams.set('week', pad(week) + year);
  return url.href;
}

const list = value => (value || '').split(',').map(s => s.trim()).filter(Boolean);

// Lectio's lesson id (absid) keeps a lesson matched to its calendar event when
// the time, room or status changes.
function lessonId(href, tip) {
  if (href) {
    const params = new URL(href).searchParams;
    for (const key of ['absid', 'aftaleid', 'id']) if (params.get(key)) return `${key}:${params.get(key)}`;
  }
  let hash = 0;
  for (const char of tip.start + tip.title + (tip.fields.holds || '')) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return `tid:${tip.start}:${Math.abs(hash).toString(36)}`;
}

export function readScheduleLesson(brick) {
  const tip = parseTooltip(brick.getAttribute('data-tooltip') || '');
  if (!tip) return null;
  const dom = readLesson(brick);
  return {
    id: lessonId(dom.href, tip),
    start: tip.start, end: tip.end,
    status: dom.status !== 'normal' ? dom.status : tip.status,
    title: tip.title || dom.title,
    holds: tip.fields.holds ? list(tip.fields.holds) : dom.holds,
    teachers: tip.fields.teachers ? list(tip.fields.teachers) : dom.teachers,
    rooms: tip.fields.rooms ? list(tip.fields.rooms) : list(dom.room),
    details: tip.details,
    href: dom.href,
    ...(dom.private && { private: true }),
  };
}

export function readSchedule(doc) {
  if (!doc.querySelector('table.s2skema')) throw new ReaderError('Skemaet blev ikke fundet');
  const lessons = new Map();
  for (const brick of doc.querySelectorAll('table.s2skema .s2skemabrik:not(.s2dagsbemaerkning)')) {
    const lesson = readScheduleLesson(brick);
    // A partly unreadable timetable is not an empty/removed lesson. Preserve
    // its previous snapshot (and Google events) until the entire week is read.
    if (!lesson) throw new ReaderError('Et modul i skemaet kunne ikke læses');
    if (lesson && !lessons.has(lesson.id)) lessons.set(lesson.id, lesson);
  }
  return Array.from(lessons.values());
}

// Dagsbemærkninger: whole-day notes ("3.g: SOP-skrivning dag 1", "Væk: bla, kj")
// Lectio lists above each day column. Their tooltip is the text, then a line
// "30/11-2026 Hele dagen" (or a time span), then any further detail.
const NOTE_DATE = /^(\d{1,2})\/(\d{1,2})-(\d{4})\b\s*(.*)$/;

function columnDate(brick) {
  const cell = brick.closest('td');
  const below = cell?.parentElement?.nextElementSibling;
  return below?.cells[cell.cellIndex]?.getAttribute('data-date') || null;
}

export function readDayNotes(doc) {
  const notes = [];
  const seen = new Set();
  for (const brick of doc.querySelectorAll('table.s2skema .s2dagsbemaerkning')) {
    const lines = (brick.getAttribute('data-tooltip') || '').split(/\r?\n/).map(line => line.trim());
    const at = lines.findIndex(line => NOTE_DATE.test(line));
    const m = at >= 0 ? lines[at].match(NOTE_DATE) : null;
    const date = m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : columnDate(brick);
    const head = (at >= 0 ? lines.slice(0, at) : lines).filter(Boolean);
    const title = head.join(' ') || (brick.textContent || '').replace(/[\s•]+/g, ' ').trim();
    const details = at >= 0 ? lines.slice(at + 1).join('\n').trim() : '';
    const when = m && !/^hele dagen$/i.test(m[4]) ? m[4].trim() : '';
    if (!date || !title) continue;
    const key = `${date}|${title}|${details}`;
    if (seen.has(key)) continue;
    seen.add(key);
    notes.push({ date, title, when, details });
  }
  return notes;
}
