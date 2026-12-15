import { accountIsolationEnabled, getItem, setItem } from '../storage';
import { createPageLocks } from './page-lock';
import { DEVICE_ACCOUNT_KEY, parseLease, sameLease, sameOwner, type AccountLease, type Owner } from './account-model';

const locks = createPageLocks();
const lockName = 'lectiomizer:device-account';
const update = <T>(run: () => Promise<T>) =>
  locks.request(lockName, { mode: 'exclusive' }, async () =>
    globalThis.navigator?.locks && !import.meta.env.MODE.startsWith('mobile')
      ? await navigator.locks.request(lockName, { mode: 'exclusive' }, run) as T
      : run());

export class DeviceAccountError extends Error {
  constructor(public mismatch = false) {
    super(mismatch
      ? 'Denne installation er bundet til en anden Lectio-elev. Brug den oprindelige konto eller en ny browserprofil.'
      : 'Lectio-kontoen kunne ikke bekræftes. Kontrollér login på Lectio.');
    this.name = 'DeviceAccountError';
  }
}

export const deviceLease = async () => parseLease(await getItem<unknown>(DEVICE_ACCOUNT_KEY, null));
const newRevision = () => crypto.randomUUID();

export async function bindOwner(owner: Owner, enroll = false, expected?: AccountLease | null): Promise<AccountLease> {
  return update(async () => {
    const current = await deviceLease();
    if (expected !== undefined) {
      const currentVersion = current?.revision ?? null;
      const expectedVersion = expected?.revision ?? null;
      const simultaneousEnrollment = enroll && !expected && current?.active && sameOwner(current, owner);
      if (currentVersion !== expectedVersion && !simultaneousEnrollment) throw new DeviceAccountError();
      if (!enroll && !sameLease(expected, current)) throw new DeviceAccountError();
    }
    if (current && !sameOwner(current, owner)) {
      if (current.active) await setItem(DEVICE_ACCOUNT_KEY, { ...current, active: false, revision: newRevision() });
      throw new DeviceAccountError(true);
    }
    if (!current && !enroll) throw new DeviceAccountError();
    if (current?.active) return current;
    // Only the foreground sign-in may re-arm an invalidated installation.
    if (!enroll && current) throw new DeviceAccountError();
    const next = { ...owner, active: true, revision: newRevision() };
    await setItem(DEVICE_ACCOUNT_KEY, next);
    const saved = await deviceLease();
    if (!sameLease(saved, next)) throw new DeviceAccountError();
    return next;
  });
}

export async function invalidateOwner(expected?: AccountLease | null) {
  return update(async () => {
    const current = await deviceLease();
    if (!current?.active || (expected !== undefined && !sameLease(expected, current))) return;
    await setItem(DEVICE_ACCOUNT_KEY, { ...current, active: false, revision: newRevision() });
  });
}

export async function assertCurrentLease(lease: AccountLease | null | undefined) {
  if (!accountIsolationEnabled()) return;
  if (!lease || !sameLease(lease, await deviceLease())) throw new DeviceAccountError();
}
