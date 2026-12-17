import { describe, expect, it } from 'vitest';
import { choicePreview, defaultSubjectColor, subjectKey } from '@/lib/subjects';

describe('default subject colours', () => {
  it('keeps the same subject colour across class prefixes', () => {
    expect(subjectKey('3a Da')).toBe('da');
    expect(defaultSubjectColor('3a Da')).toEqual(defaultSubjectColor('2b da'));
  });

  it('keeps automatic bars within the blue and teal range', () => {
    for (const subject of ['Da', 'Ma', 'En', 'Fy', 'Ke', 'Ty', 'Hi', 'Bi', 'Id', 'Sa', 'Re', 'Ge']) {
      const hue = Number(defaultSubjectColor(subject).bar.match(/ (\d+)\)/)?.[1]);
      expect(hue).toBeGreaterThanOrEqual(165);
      expect(hue).toBeLessThanOrEqual(260);
    }
  });

  it('retains explicit colour choices outside the automatic palette', () => {
    expect(choicePreview('red').bar).toContain(' 25)');
    expect(choicePreview('purple').bar).toContain(' 305)');
  });
});
