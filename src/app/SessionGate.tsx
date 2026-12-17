import { Activity, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSettings } from '@/lib/settings';
import { queryClient, readElevId } from '@/lib/lectio/query';
import { verifiedStudent } from '@/lib/lectio/student-identity';
import { NotLoggedInError, getPage, isFixtureMode, usesAccountBoundary } from '@/lib/lectio/client';
import { pageUrl, PATHS } from '@/lib/lectio/paths';
import { bindOwner, deviceLease, DeviceAccountError, invalidateOwner } from '@/lib/lectio/device-account';
import { DEVICE_ACCOUNT_KEY, parseLease } from '@/lib/lectio/account-model';
import { onItemChange } from '@/lib/storage';
import { LoginGate } from './Onboarding';

class SessionUnverifiedError extends Error {
  constructor(public mismatch = false) {
    super(mismatch
      ? 'En anden elev er logget ind. Log ind med den oprindelige konto på Lectio, før du fortsætter.'
      : 'Lectiomizer kunne ikke bekræfte en elevkonto. Tjek forbindelsen og din konto på Lectio.');
  }
}

/** Fail closed in the UI when the authenticated student cannot be determined. */
export function SessionGate({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  const { settings } = useSettings();
  const school = settings.school!;
  return <SchoolSessionGate key={school.id} school={school} fallback={fallback}>{children}</SchoolSessionGate>;
}

function SchoolSessionGate({ school, fallback, children }: {
  school: NonNullable<ReturnType<typeof useSettings>['settings']['school']>;
  fallback: ReactNode;
  children: ReactNode;
}) {
  const originalOwner = useRef<string | null>(null);
  const fixture = isFixtureMode();
  const session = useQuery({
    queryKey: ['session', school.id],
    queryFn: async () => {
      const expected = new URL(pageUrl(school.id, PATHS.home));
      const before = usesAccountBoundary() ? await deviceLease() : null;
      const doc = await getPage(expected.href);
      const owner = fixture ? readElevId(doc) : verifiedStudent(doc);
      if (fixture) return owner ?? '';
      const returned = new URL(doc.URL);
      if (returned.origin !== expected.origin || returned.pathname.toLowerCase() !== expected.pathname.toLowerCase() || !owner) {
        if (usesAccountBoundary()) await invalidateOwner(before);
        throw new SessionUnverifiedError();
      }
      if (usesAccountBoundary()) await bindOwner({ school: school.id, student: owner }, true, before);
      if (originalOwner.current && originalOwner.current !== owner) throw new SessionUnverifiedError(true);
      originalOwner.current = owner;
      return owner;
    },
    retry: false,
    refetchOnMount: fixture ? false : 'always',
    refetchOnWindowFocus: fixture ? false : 'always',
    staleTime: 5 * 60_000,
  });

  // Also bind the initial owner when the query was already cached by this app.
  useEffect(() => {
    if (session.isSuccess && session.data && !originalOwner.current) originalOwner.current = session.data;
  }, [session.isSuccess, session.data]);

  useEffect(() => {
    const recheck = () => queryClient.refetchQueries({ queryKey: ['session', school.id], exact: true }, { cancelRefetch: false });
    const offQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error' || event.query.queryKey[0] === 'session') return;
      if (event.action.error instanceof NotLoggedInError) void recheck();
    });
    const offMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error' && event.action.error instanceof NotLoggedInError) void recheck();
    });
    const offOwner = usesAccountBoundary() ? onItemChange(DEVICE_ACCOUNT_KEY, (record) => {
      if (!parseLease(record)?.active) void recheck();
    }) : () => {};
    return () => { offQueries(); offMutations(); offOwner(); };
  }, [school.id]);

  const changedOwner =
    (session.error instanceof SessionUnverifiedError || session.error instanceof DeviceAccountError) && session.error.mismatch;
  const showApp = !session.isPending && !session.isError && (fixture || !session.isFetching);
  const [hasShownApp, setHasShownApp] = useState(false);

  useEffect(() => {
    if (showApp) setHasShownApp(true);
    else if (changedOwner) setHasShownApp(false);
  }, [showApp, changedOwner]);

  useEffect(() => {
    if (!session.isError) return;
    const predicate = (q: { queryKey: readonly unknown[] }) => q.queryKey[0] !== 'session';
    void queryClient.cancelQueries({ predicate });
    // Preserve the previous student's view and draft state while the account
    // is unverified. A confirmed account change must discard both immediately.
    if (changedOwner) {
      queryClient.removeQueries({ predicate });
      queryClient.getMutationCache().clear();
    }
  }, [session.isError, changedOwner]);

  let status: ReactNode = null;
  if (!showApp) {
    if (session.error instanceof NotLoggedInError) {
      status = <LoginGate school={school} checking={session.isFetching} onCheck={() => void session.refetch()} />;
    } else if (session.isPending || session.isFetching) {
      status = fallback;
    } else if (session.isError) {
      status = (
        <main className="mx-auto max-w-lg p-6">
          <h1 className="text-xl font-semibold">Lectiomizer er låst</h1>
          <p role="alert" className="my-3">{session.error instanceof SessionUnverifiedError || session.error instanceof DeviceAccountError
            ? session.error.message
            : 'Lectiomizer kunne ikke kontrollere din konto. Dine data vises ikke, før kontrollen lykkes.'}</p>
          <button type="button" className="underline" onClick={() => void session.refetch()}>Tjek igen</button>
        </main>
      );
    } else {
      status = fallback;
    }
  }

  return (
    <>
      {(showApp || (hasShownApp && !changedOwner)) && (
        <Activity mode={showApp ? 'visible' : 'hidden'}>{children}</Activity>
      )}
      {status}
    </>
  );
}
