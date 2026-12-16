import { describe, expect, it } from 'vitest';
import { normalizeAccent } from '../src/lib/appearance';

describe('appearance palettes', () => {
  it.each(['blue', 'teal', 'cyan', 'ocean'] as const)('keeps the %s preset', (accent) => {
    expect(normalizeAccent(accent)).toBe(accent);
  });

  it.each([
    ['coral', 'blue'],
    ['green', 'teal'],
    ['violet', 'ocean'],
    ['pink', 'cyan'],
    [undefined, 'blue'],
    ['unknown', 'blue'],
    [null, 'blue'],
  ])('maps saved value %s to %s', (saved, expected) => {
    expect(normalizeAccent(saved)).toBe(expected);
  });
});
