// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseDocument, isLoginPage, postbackTarget } from '@/lib/lectio/client';
import { readHome } from '@/lib/lectio/readers/home.js';
import { readAssignments } from '@/lib/lectio/readers/assignments.js';
import { readAssignment } from '@/lib/lectio/readers/assignment.js';
import { readMessages } from '@/lib/lectio/readers/messages.js';
import { readGrades } from '@/lib/lectio/readers/grades.js';
import { readAbsence } from '@/lib/lectio/readers/absence.js';
import { readActivity } from '@/lib/lectio/readers/activity.js';
import { readDayNotes, readSchedule } from '@/lib/lectio/readers/schedule.js';

const index: Record<string, string> = JSON.parse(readFileSync('fixtures-test/index.json', 'utf8'));
const load = (path: string) => {
  const key = Object.keys(index).find((k) => k.startsWith('/lectio/123/' + path.toLowerCase()))!;
  return parseDocument(readFileSync('fixtures-test/' + index[key], 'utf8'), 'https://www.lectio.dk' + key);
};

describe('readers on fetched (DOMParser) documents', () => {
  it('reads every page kind', () => {
    const cases: Array<[string, (d: Document) => any]> = [
      ['forside.aspx', readHome], ['opgaverelev.aspx', readAssignments], ['elevaflevering.aspx', readAssignment],
      ['beskeder2.aspx', readMessages], ['grades/grade_report.aspx', readGrades], ['subnav/fravaerelev_fravaersaarsager.aspx', readAbsence],
      ['aktivitet/aktivitetforside2.aspx', readActivity], ['skemany.aspx', readSchedule],
    ];
    for (const [path, read] of cases) {
      const doc = load(path);
      expect(isLoginPage(doc.URL, doc), path).toBe(false);
      expect(() => read(doc), path).not.toThrow();
    }
  });
  it('resolves links against Lectio', () => {
    const data = readAssignments(load('opgaverelev.aspx'));
    expect(data.assignments[0].href).toMatch(/^https:\/\/www\.lectio\.dk\/lectio\/123\//);
  });
  it('parses postback targets', () => {
    const doc = parseDocument(`<a href="javascript:__doPostBack('s$m$Content$x','DEL$1')">x</a>`, 'https://www.lectio.dk/lectio/1/a.aspx');
    expect(postbackTarget(doc.querySelector('a'))).toEqual({ target: 's$m$Content$x', argument: 'DEL$1' });
  });
});

describe('readGrades diploma', () => {
  it('ignores the mobile-only cell Lectio nests in each diploma row', () => {
    const mobile = '<td class="OnlyMobile" colspan="7"><table><tbody><tr><th colspan="2">Årskarakter</th></tr><tr><td>Karakter:</td><td>7</td></tr></tbody></table></td>';
    const cells = (vals: string[]) => vals.map((v, i) => `<td class="OnlyDesktop${i ? '' : ' noWrap'}">${v}</td>`).join('');
    const html = `<form><table id="x_karakterView_KarakterGV"><tbody><tr><th>Hold</th><th>Fag</th></tr></tbody></table>
      <section><span class="islandHeader">Bevistype: HTX v4</span><div id="x_DiplomaGradesIsland_pa"><div id="x_printareaDiplomaLines"><table><tbody>
      <tr class="OnlyDesktop"><th rowspan="2">Fag</th><th colspan="3">Årskarakter</th><th colspan="3">Eksamenskarakter</th></tr>
      <tr class="OnlyDesktop"><th>Vægt</th><th>Karakter</th><th>ECTS</th><th>Vægt</th><th>Karakter</th><th>ECTS</th></tr>
      <tr>${cells(['Kemi B, mdt.', '0,75', '12', 'A', '1,5', '4', 'D'])}${mobile}</tr>
      <tr>${cells(['Biologi C', '1', '7', 'C', '-', '-', '-'])}${mobile}</tr>
      </tbody></table></div></div></section></form>`;
    const diploma = readGrades(parseDocument(html, 'https://www.lectio.dk/lectio/1/grades/grade_report.aspx')).diplomas[0] as any;
    expect(diploma.title).toBe('HTX v4');
    expect(diploma.lines.map((l: any) => l.subject)).toEqual(['Kemi B, mdt.', 'Biologi C']);
    expect(diploma.lines[0].results[1].fields).toEqual({ Vægt: '1,5', Karakter: '4', ECTS: 'D' });
    expect(diploma.lines[1].results[1].empty).toBe(true);
  });
});

describe('readDayNotes', () => {
  const note = (tip: string) => `<a class="s2skemabrik s2normal s2dagsbemaerkning" data-tooltip="${tip}"><div class="s2skemabrikcontent"><span class="separator-undervalue">x</span></div></a>`;
  const html = `<table class="s2skema"><tbody>
    <tr class="s2dayHeader"><td></td><td>Mandag (30/11)</td><td>Tirsdag (1/12)</td></tr>
    <tr><td class="s2infoHeader"></td>
      <td class="s2infoHeader s2skemabrikcontainer"><div>${note('3.g: SOP-skrivning dag 1\n30/11-2026 Hele dagen')}${note('Væk: bla, kj\n30/11-2026 Hele dagen')}</div></td>
      <td class="s2infoHeader s2skemabrikcontainer"><div>${note('Alle: Lektiecafé\n1/12-2026 14:30 til 16:00\nI kantinen')}</div></td></tr>
    <tr><td></td><td data-date="2026-11-30"></td><td data-date="2026-12-01"></td></tr>
  </tbody></table>`;
  const doc = parseDocument(html, 'https://www.lectio.dk/lectio/1/SkemaNy.aspx');

  it('reads each day note with its date, time and detail', () => {
    expect(readDayNotes(doc)).toEqual([
      { date: '2026-11-30', title: '3.g: SOP-skrivning dag 1', when: '', details: '' },
      { date: '2026-11-30', title: 'Væk: bla, kj', when: '', details: '' },
      { date: '2026-12-01', title: 'Alle: Lektiecafé', when: '14:30 til 16:00', details: 'I kantinen' },
    ]);
  });
  it('keeps day notes out of the lessons', () => {
    expect(readSchedule(doc)).toEqual([]);
  });
});
