// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { verifiedStudent } from '@/lib/lectio/student-identity';

const origin = 'https://www.lectio.dk';
const home = origin + '/lectio/123/forside.aspx';
const marker = (value: string) => '<meta name="msapplication-starturl" content="' + value.replaceAll('&','&amp;') + '">';
const read = (html: string, url = home) => verifiedStudent(parseDocument(html, url));
describe('verified student identity for access decisions', () => {
  it.each([
    'SkemaNy.aspx?elevid=42',
    'SkemaNy.aspx?type=elev&elevid=42',
    '/lectio/123/SkemaNy.aspx?elevid=42&type=ELEV',
    origin + '/lectio/123/SkemaNy.aspx?elevid=42',
  ])('accepts a single same-school marker: %s', (value) => {
    expect(read(marker(value))).toBe('42');
  });

  it.each([
    ['', 'missing marker'],
    ['<nav><a href="SkemaNy.aspx?elevid=42">A public navigation item</a></nav>', 'navigation link alone'],
    [marker(''), 'empty marker'],
    [marker('SkemaNy.aspx?type=elev'), 'no student number'],
    [marker('SkemaNy.aspx?elevid=abc'), 'incorrect student number type'],
    [marker('SkemaNy.aspx?elevid=42&type=laerer'), 'non-student role'],
    [marker('SkemaNy.aspx?elevid=42&type='), 'empty role'],
    [marker('SkemaNy.aspx?elevid=42&elevid=42'), 'duplicated student field'],
    [marker('SkemaNy.aspx?elevid=42&type=elev&type=elev'), 'duplicated role field'],
    [marker('/lectio/124/SkemaNy.aspx?elevid=42'), 'different school'],
    [marker('https://outside.example/lectio/123/SkemaNy.aspx?elevid=42'), 'different origin'],
    [marker('http://www.lectio.dk/lectio/123/SkemaNy.aspx?elevid=42'), 'non-HTTPS origin'],
    [marker('SkemaNy.aspx?elevid=42') + marker('SkemaNy.aspx?elevid=43'), 'ambiguous metadata'],
  ])('refuses %s (%s)', (html) => {
    expect(read(html)).toBeNull();
  });

  it.each([
    'https://outside.example/lectio/123/forside.aspx',
    'http://www.lectio.dk/lectio/123/forside.aspx',
    origin + '/forside.aspx',
    origin + '/lectio/abc/forside.aspx',
  ])('does not trust student metadata on an unexpected document URL: %s', (url) => {
    expect(read(marker('SkemaNy.aspx?elevid=42'), url)).toBeNull();
  });
});
