export type Accent = 'blue' | 'teal' | 'cyan' | 'ocean';

/** Map older saved palettes to the closest option in the blue and teal palette. */
export function normalizeAccent(value: unknown): Accent {
  switch (value) {
    case 'blue':
    case 'teal':
    case 'cyan':
    case 'ocean':
      return value;
    case 'green':
      return 'teal';
    case 'violet':
      return 'ocean';
    case 'pink':
      return 'cyan';
    default:
      return 'blue';
  }
}
