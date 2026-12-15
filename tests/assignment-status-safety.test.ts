 // @vitest-environment jsdom
import { expect, it } from 'vitest';
import { kindOfStatus } from '@/features/assignments/model';
import { statusKind } from '@/lib/lectio/readers/assignments';

it('does not classify a non-submission as delivered', () => {
  const cell = document.createElement('td');
  for (const [label, expected] of [['Ikke afleveret', 'missing'], ['Endnu ikke afleveret', 'missing'], ['Afleveret for sent', 'delivered'], ['Delvist afleveret', 'other'], ['Afventer', 'waiting']]) {
    cell.textContent = label;
    expect(kindOfStatus(label)).toBe(expected);
    expect(statusKind(cell)).toBe(expected);
  }
  cell.innerHTML = '<span class="exercisemissing"></span>Afleveret';
  expect(statusKind(cell)).toBe('missing');
});
