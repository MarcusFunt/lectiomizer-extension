import { getItem, removeItems, setItem } from '@/lib/storage';
import { assertCurrentLease } from '@/lib/lectio/device-account';
import type { AccountLease } from '@/lib/lectio/account-model';

type PendingHandIn = { documentId: string; startedAt: number };
const key = (exercise: string) => 'pending-hand-in:v1:' + exercise;

export async function pendingHandIn(lease: AccountLease, exercise: string): Promise<PendingHandIn | null> {
  await assertCurrentLease(lease);
  const marker = await getItem<unknown>(key(exercise), null);
  await assertCurrentLease(lease);
  if (marker === null) return null;
  const r = marker as Partial<PendingHandIn>;
  if (typeof r?.documentId !== 'string' || !/^\d{1,20}$/.test(r.documentId) || typeof r.startedAt !== 'number' || !Number.isFinite(r.startedAt)) {
    throw new Error('Afleveringsstatus kunne ikke læses. Kontrollér opgaven i Lectio.');
  }
  return { documentId: r.documentId, startedAt: r.startedAt };
}

export async function recordPendingHandIn(lease: AccountLease, exercise: string, documentId: string) {
  if (await pendingHandIn(lease, exercise)) throw new Error('En tidligere aflevering skal kontrolleres i Lectio.');
  const marker = { documentId, startedAt: Date.now() };
  await setItem(key(exercise), marker);
  // A persistent write must succeed before the final form can go out.
  if ((await pendingHandIn(lease, exercise))?.documentId !== documentId) throw new Error('Afleveringsstatus kunne ikke gemmes. Brug Lectio.');
}

export async function clearPendingHandIn(lease: AccountLease, exercise: string, documentId: string) {
  if ((await pendingHandIn(lease, exercise))?.documentId !== documentId) return;
  await removeItems([key(exercise)]);
}
