// Reads OpgaverElev.aspx: the assignment list and its two native filters.
import { text } from '../page-data.js';
import { parseAssignmentDeadline } from './deadline.js';
import { ReaderError, noRecordText, readRows } from './util.js';

/** @returns {'missing'|'waiting'|'delivered'|'other'} */
export function assignmentStatusText(value) {
  const status = String(value || '').trim().toLowerCase();
  if (/\bikke\s+afleveret\b|\bmangler\b|\bude\-?blevet\b/.test(status)) return 'missing';
  if (/^afleveret\b/.test(status)) return 'delivered';
  if (/\b(?:afventer|venter)\b/.test(status)) return 'waiting';
  return 'other';
}

export function statusKind(cell) {
  const fromText = assignmentStatusText(text(cell));
  if (cell?.querySelector('.exercisemissing') || fromText === 'missing') return 'missing';
  if (cell?.querySelector('.exercisewait')) return 'waiting';
  return fromText;
}

// Lectio writes the assignment absence as "100 %", "0%" or leaves it empty.
export function absencePercent(value) {
  const match = String(value || '').match(/(\d+(?:[.,]\d+)?)\s*%/);
  return match ? Number(match[1].replace(',', '.')) : null;
}

export function readAssignments(doc) {
  const table = doc.querySelector('[id$="ExerciseGV"]');
  if (!table) throw new ReaderError('Opgavelisten blev ikke fundet');
  const { labels, rows } = readRows(table);
  if (rows.length && !labels.includes('Opgavetitel')) throw new ReaderError('Opgavelisten mangler kolonnen "Opgavetitel"');
  const value = (cells, label) => text(cells[label]);
  return {
    filters: Array.from(doc.querySelectorAll('#printStudentAssignmentsArea input[type=checkbox]')).map(input => ({
      label: text(doc.querySelector(`label[for="${input.id}"]`)) || input.id, checked: input.checked, source: input,
    })),
    assignments: rows.map(({ cells }) => {
      const link = cells.Opgavetitel?.querySelector('a[href]');
      const deadline = cells.Frist?.querySelector('[title]')?.getAttribute('title') || value(cells, 'Frist');
      return {
        title: value(cells, 'Opgavetitel'), href: link ? link.href : null,
        hold: value(cells, 'Hold'), week: value(cells, 'Uge'),
        deadlineText: value(cells, 'Frist'), deadline: parseAssignmentDeadline(deadline),
        studentTime: value(cells, 'Elevtid'),
        status: value(cells, 'Status'), statusKind: statusKind(cells.Status),
        absence: value(cells, 'Fravær'), absencePercent: absencePercent(value(cells, 'Fravær')), awaiting: value(cells, 'Afventer'),
        note: value(cells, 'Opgavenote'), grade: value(cells, 'Karakter'), studentNote: value(cells, 'Elevnote'),
      };
    }),
    empty: rows.length ? null : noRecordText(table) ?? 'Der er ingen opgaver',
  };
}
