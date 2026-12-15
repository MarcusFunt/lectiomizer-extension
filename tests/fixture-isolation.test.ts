// @vitest-environment node
import { expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

it('generates test fixtures separately from captured pages', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lectiomizer-fixture-test-'));
  try {
    mkdirSync(join(dir, 'fixtures'));
    const captured = join(dir, 'fixtures', 'index.json');
    writeFileSync(captured, '{"private-capture":"captured.html"}');
    const result = spawnSync(process.execPath, [resolve('scripts/gen-fixtures.mjs')], { cwd: dir, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(captured, 'utf8')).toBe('{"private-capture":"captured.html"}');
    const generated = readFileSync(join(dir, 'fixtures-test', 'index.json'), 'utf8');
    expect(generated).not.toContain('private-capture');
    expect(Object.keys(JSON.parse(generated)).length).toBeGreaterThan(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
