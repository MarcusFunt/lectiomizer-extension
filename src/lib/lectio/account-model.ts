export const DEVICE_ACCOUNT_KEY = 'device-account:v1';
export type Owner = { school: string; student: string };
export type AccountLease = Owner & { revision: string; active: boolean };

export function parseLease(value: unknown): AccountLease | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Partial<AccountLease>;
  return typeof r.school === 'string' && /^\d{1,6}$/.test(r.school) &&
    typeof r.student === 'string' && /^\d{1,15}$/.test(r.student) &&
    typeof r.revision === 'string' && r.revision.length > 0 && typeof r.active === 'boolean'
    ? r as AccountLease : null;
}

export const sameOwner = (a: Owner, b: Owner) => a.school === b.school && a.student === b.student;
export const sameLease = (a: AccountLease | null, b: AccountLease | null) =>
  !!a && !!b && a.active && b.active && sameOwner(a, b) && a.revision === b.revision;
