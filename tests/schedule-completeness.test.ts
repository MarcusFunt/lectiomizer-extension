// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { readSchedule } from '@/lib/lectio/readers/schedule.js';

const page = (bricks: string) => parseDocument(
  '<table class="s2skema"><tr><td>' + bricks + '</td></tr></table>',
  'https://www.lectio.dk/lectio/123/SkemaNy.aspx',
);

describe('schedule completeness', () => {
  it.each(['<div class="s2skemabrik">Lesson</div>', '<a class="s2skemabrik" href="/lesson">Lesson</a>'])(
    'rejects an unreadable lesson brick %s', (brick) => {
      expect(() => readSchedule(page(brick))).toThrow('Et modul i skemaet kunne ikke læses');
    },
  );
  it('ignores explicitly marked day notes', () => {
    expect(readSchedule(page('<div class="s2skemabrik s2dagsbemaerkning">Note</div>'))).toEqual([]);
  });
  it('accepts a readable lesson without a link', () => {
    expect(readSchedule(page('<div class="s2skemabrik" data-tooltip="Lesson&#10;8/10-2026 10:00 til 11:00">Lesson</div>'))).toHaveLength(1);
  });
});
