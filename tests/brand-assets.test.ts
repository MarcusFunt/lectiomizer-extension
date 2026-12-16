import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Lectiomizer brand assets', () => {
  it.each([16, 32, 48, 96, 128])('ships a %i px PNG icon at its declared size', (size) => {
    const png = readFileSync(`public/icon/${size}.png`);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
  });

  it('uses the same blue artwork in the app and project documentation', () => {
    const brand = readFileSync('public/icon/brand.svg', 'utf8');
    expect(brand).toBe(readFileSync('docs/logo.svg', 'utf8'));
    expect(brand).toContain('#2463D9');
    const page = readFileSync('src/entrypoints/app/index.html', 'utf8');
    expect(page).toContain('type="image/svg+xml" href="/icon/brand.svg"');
    expect(page).toContain('href="/icon/32.png"');
  });
});
