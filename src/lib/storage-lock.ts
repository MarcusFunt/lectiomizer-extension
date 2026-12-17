import { createPageLocks } from './lectio/page-lock';

// Web Locks coordinate extension pages sharing storage. The native shell and
// development previews use the same ordering within their single page.
const localLocks = createPageLocks();

export async function withStorageLock<T>(name: string, work: () => Promise<T>): Promise<T> {
  const key = `lectiomizer:storage:${name}`;
  const locks = globalThis.navigator?.locks;
  if (locks) return await locks.request(key, { mode: 'exclusive' }, work);
  return localLocks.request(key, { mode: 'exclusive' }, work);
}
