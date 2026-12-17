// Private appointments (Lectio's "Privat aftale"): the student's own entries in
// their schedule, seen by no one else. They open in a dialog over the schedule,
// addressed by ?aftale=<aftaleid> (or ?aftale=ny), and are saved and deleted
// through Lectio's own privat_aftale.aspx form.
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useMutation, useQueryClient, type Query } from '@tanstack/react-query';
import { Dialog } from 'radix-ui';
import { ExternalLink, Loader2, Lock, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { postback } from '@/lib/lectio/client';
import { appointmentPath, pageUrl } from '@/lib/lectio/paths';
import { useLectioPage, useSchoolId } from '@/lib/lectio/query';
import {
  APPOINTMENT_DELETE,
  APPOINTMENT_FIELDS,
  APPOINTMENT_SAVE,
  appointmentErrors,
  isAppointmentPage,
  lectioDateTime,
  readAppointment,
} from '@/lib/lectio/readers/appointment.js';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { appointmentId, type Lesson } from './lessons';
import { dayKey, weekOf, weekParam } from './week';

export interface Appointment {
  id: string | null;
  title: string;
  /** Local "YYYY-MM-DDTHH:mm". */
  start: string;
  end: string;
  comment: string;
  canDelete: boolean;
}

const read = readAppointment as (doc: Document) => Appointment;
export const NEW = 'ny';
const PARAM = 'aftale';

/** Colours of a private appointment: quiet and neutral next to the subjects. */
export const PRIVATE_COLOR = { bg: 'var(--color-surface-2)', fg: 'var(--color-fg)', bar: 'var(--color-fg-subtle)' };

const pad = (n: number) => String(n).padStart(2, '0');
const local = (d: Date) => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const plusMinutes = (value: string, minutes: number) => local(new Date(new Date(value).getTime() + minutes * 60_000));

/** A sensible start for a new appointment: the next whole hour today, or 16:00 on `day`. */
export function defaultStart(day: Date | null, now = new Date()): string {
  if (!day || dayKey(day) === dayKey(now)) {
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
    return local(next);
  }
  return `${dayKey(day)}T16:00`;
}

// ------------------------------------------------------------------ opening

type LoadedForm = { doc: Document; offline?: unknown };

interface Opener {
  /** Opens an existing appointment, or a new one starting at `start`. */
  open: (target: { id: string } | { start: string }) => void;
  /** Closes the dialog and deletes in the background; the appointment is hidden meanwhile. */
  remove: (loaded: LoadedForm, id: string, title: string) => void;
}
const OpenerContext = createContext<Opener | null>(null);
export const useAppointmentOpener = () => useContext(OpenerContext);

/**
 * In-app address of a private appointment: on the schedule the current
 * params are kept (week, comparison); elsewhere the schedule opens on its week.
 */
export function useAppointmentHref(lesson: Lesson): string | null {
  const id = appointmentId(lesson);
  const location = useLocation();
  if (!id) return null;
  const params = location.pathname === '/schedule' ? new URLSearchParams(location.search) : new URLSearchParams({ week: weekParam(weekOf(lesson.startDate)) });
  params.set(PARAM, id);
  return `/schedule?${params}`;
}

// Appointments being deleted: hidden from the schedule until Lectio has answered.
let deleting: ReadonlySet<string> = new Set();
const deletingListeners = new Set<() => void>();
function markDeleting(id: string, on: boolean) {
  const next = new Set(deleting);
  if (on) next.add(id);
  else next.delete(id);
  deleting = next;
  for (const listener of deletingListeners) listener();
}
const subscribeDeleting = (listener: () => void) => {
  deletingListeners.add(listener);
  return () => deletingListeners.delete(listener);
};
/** Ids (aftaleid) of private appointments being deleted right now. */
export const useDeletingAppointments = () => useSyncExternalStore(subscribeDeleting, () => deleting, () => deleting);

/** The dialog for ?aftale=…, plus a context so blocks and buttons can open it. */
export function AppointmentProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const current = params.get(PARAM);
  const [draftStart, setDraftStart] = useState<string | null>(null);
  const setParam = (value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(PARAM, value);
        else next.delete(PARAM);
        return next;
      },
      { replace: !value },
    );
  const opener = useMemo<Opener>(
    () => ({
      open: (target) => {
        if ('id' in target) setParam(target.id);
        else {
          setDraftStart(target.start);
          setParam(NEW);
        }
      },
      remove: (loaded, id, title) => {
        setFailure(null);
        markDeleting(id, true);
        setParam(null);
        submit(loaded, { target: APPOINTMENT_DELETE, argument: 'Delete' }, 'Lectio slettede den ikke.')
          .then(() => client.invalidateQueries({ predicate: showsSchedule }))
          .catch((error: Error) => setFailure(`“${title || 'Aftalen'}” blev ikke slettet. ${error.message}`))
          .finally(() => markDeleting(id, false));
      },
    }),
    [setParams, client],
  );
  return (
    <OpenerContext.Provider value={opener}>
      {children}
      {current && <AppointmentDialog key={current} id={current === NEW ? null : current} draftStart={draftStart} onClose={() => setParam(null)} />}
      {failure && (
        <div role="alert" className="fixed bottom-4 left-1/2 z-50 mobile:bottom-[calc(var(--chrome-bottom)+1rem)] flex w-[min(440px,calc(100vw-32px))] -translate-x-1/2 items-start gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-[13px] text-danger-soft-fg shadow-pop animate-pop">
          <span className="flex-1">{failure}</span>
          <button type="button" onClick={() => setFailure(null)} aria-label="Luk" className="rounded p-0.5 text-fg-subtle hover:bg-surface-2 hover:text-fg mobile:-m-2 mobile:p-2.5">
            <X className="size-3.5" />
          </button>
        </div>
      )}
    </OpenerContext.Provider>
  );
}

// ------------------------------------------------------------------ actions

/** Every cached schedule (own weeks, forside, week-lessons) may show the appointment. */
const showsSchedule = (q: Query) => {
  const [kind, url] = q.queryKey as [string, string | undefined];
  if (kind === 'lectio-week-lessons') return true;
  return kind === 'lectio' && typeof url === 'string' && /\/(skemany|forside|privat_aftale)\.aspx/i.test(url);
};

/** Posts the appointment form back to Lectio; throws with Lectio's own errors when it shows the form again. */
async function submit(loaded: LoadedForm | undefined, options: Parameters<typeof postback>[1], failed = 'Lectio gemte ikke aftalen. Tjek felterne og prøv igen.') {
  if (!loaded) throw new Error('Aftalen er ikke hentet endnu');
  if (loaded.offline) throw new Error('Lectio kan ikke nås lige nu. Prøv igen, når du er online.');
  const doc = await postback(loaded.doc, options);
  // Lectio sends a saved form on to the schedule; a form it shows again was not saved.
  if (isAppointmentPage(doc)) throw new Error(appointmentErrors(doc).join(' ') || failed);
}

function useAppointmentSave(loaded: LoadedForm | undefined) {
  const client = useQueryClient();
  const run = (options: Parameters<typeof postback>[1]) => submit(loaded, options);
  const done = () => client.invalidateQueries({ predicate: showsSchedule });
  const save = useMutation({
    mutationFn: (value: { title: string; start: string; end: string; comment: string }) => {
      const start = lectioDateTime(value.start);
      const end = lectioDateTime(value.end);
      return run({
        target: APPOINTMENT_SAVE,
        fields: {
          [APPOINTMENT_FIELDS.title]: value.title.trim(),
          [APPOINTMENT_FIELDS.startDate]: start.date,
          [APPOINTMENT_FIELDS.startTime]: start.time,
          [APPOINTMENT_FIELDS.endDate]: end.date,
          [APPOINTMENT_FIELDS.endTime]: end.time,
          [APPOINTMENT_FIELDS.comment]: value.comment.replace(/\r?\n/g, '\r\n'),
        },
      });
    },
    onSuccess: done,
  });
  return save;
}

// ------------------------------------------------------------------ dialog

const fieldLabel = 'mb-1 block text-[12.5px] font-medium text-fg-muted';

function AppointmentDialog({ id, draftStart, onClose }: { id: string | null; draftStart: string | null; onClose: () => void }) {
  const school = useSchoolId();
  const path = appointmentPath(id);
  // Always a fresh form: Lectio's viewstate must match what is saved.
  const page = useLectioPage(path, read, { staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, retainForm: true });
  const loaded = page.data;
  const save = useAppointmentSave(loaded);
  const opener = useAppointmentOpener();
  const busy = save.isPending;
  const error = save.error as Error | null;
  const [confirming, setConfirming] = useState(false);

  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');
  const [comment, setComment] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!loaded || ready) return;
    const a = loaded.data;
    const start = a.start || draftStart || defaultStart(null);
    const end = a.end || plusMinutes(start, 60);
    setTitle(a.title);
    setStartDate(start.slice(0, 10));
    setStartTime(start.slice(11, 16));
    setEndDate(end.slice(0, 10));
    setEndTime(end.slice(11, 16));
    setComment(a.comment);
    setReady(true);
  }, [loaded, ready, draftStart]);

  // Moving the start keeps the length, as calendars do.
  const moveStart = (date: string, time: string) => {
    const before = new Date(`${startDate}T${startTime}`).getTime();
    const length = new Date(`${endDate}T${endTime}`).getTime() - before;
    setStartDate(date);
    setStartTime(time);
    const next = new Date(`${date}T${time}`);
    if (!Number.isNaN(next.getTime()) && Number.isFinite(length) && length > 0) {
      const end = local(new Date(next.getTime() + length));
      setEndDate(end.slice(0, 10));
      setEndTime(end.slice(11, 16));
    }
  };

  const start = `${startDate}T${startTime}`;
  const end = `${endDate}T${endTime}`;
  const order = ready && startDate && startTime && endDate && endTime && end <= start ? 'Slut skal være efter start.' : '';
  const valid = ready && !!title.trim() && !!startDate && !!startTime && !!endDate && !!endTime && !order;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    save.mutate({ title, start, end, comment }, { onSuccess: onClose });
  };

  const isNew = !id;
  const multiDay = startDate !== endDate;
  const lectioHref = pageUrl(school, path);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && !busy && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/20 animate-fade" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[10vh] left-1/2 z-50 flex max-h-[80vh] w-[min(440px,calc(100vw-32px))] mobile:top-[calc(var(--chrome-top)+0.75rem)] mobile:max-h-[calc(100dvh-var(--chrome-top)-1.5rem)] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-pop outline-none animate-pop"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <Dialog.Title className="flex items-center gap-2 text-[15px] font-semibold">
              <Lock className="size-4 text-fg-subtle" />
              {isNew ? 'Ny privat aftale' : 'Privat aftale'}
            </Dialog.Title>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon-sm" asChild title="Åbn i Lectio" aria-label="Åbn i Lectio">
                <a href={lectioHref} target="_blank" rel="noreferrer">
                  <ExternalLink />
                </a>
              </Button>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Luk" disabled={busy}>
                  <X />
                </Button>
              </Dialog.Close>
            </div>
          </div>
          {page.error ? (
            <div className="space-y-3 p-4 text-[13.5px]">
              <p className="text-danger-soft-fg">Aftalen kunne ikke hentes fra Lectio{(page.error as Error).message ? `: ${(page.error as Error).message}` : '.'}</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => page.refetch()}>Prøv igen</Button>
                <Button size="sm" variant="ghost" onClick={onClose}>Luk</Button>
              </div>
            </div>
          ) : !ready ? (
            <div className="space-y-3 p-4" aria-busy="true" aria-label="Henter aftalen">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4">
                <label className="block">
                  <span className={fieldLabel}>Titel</span>
                  <Input autoFocus={isNew} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Fx tandlæge, køreskole, arbejde" maxLength={200} required />
                </label>
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <label className="block">
                    <span className={fieldLabel}>{multiDay ? 'Start' : 'Dato'}</span>
                    <DatePicker aria-label={multiDay ? 'Start' : 'Dato'} value={startDate} onChange={(d) => moveStart(d, startTime)} />
                  </label>
                  <label className="block">
                    <span className={fieldLabel}>Fra</span>
                    <Input type="time" value={startTime} onChange={(e) => moveStart(startDate, e.target.value)} required className="w-[7.5rem] tabular-nums mobile:w-[8.5rem]" />
                  </label>
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <label className="block">
                    <span className={fieldLabel}>Slut</span>
                    <DatePicker aria-label="Slut" value={endDate} min={startDate} onChange={setEndDate} />
                  </label>
                  <label className="block">
                    <span className={fieldLabel}>Til</span>
                    <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required className="w-[7.5rem] tabular-nums mobile:w-[8.5rem]" />
                  </label>
                </div>
                {order && <p className="text-[12.5px] text-danger-soft-fg">{order}</p>}
                <label className="block">
                  <span className={fieldLabel}>Kommentar</span>
                  <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} />
                </label>
                <p className="flex items-center gap-1.5 text-[12px] text-fg-subtle">
                  <Lock className="size-3.5" /> Private aftaler kan ikke ses af andre.
                </p>
                {error && (
                  <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger-soft-fg">
                    {error.message}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 border-t border-border px-4 py-3">
                {!isNew && loaded?.data.canDelete && (
                  confirming ? (
                    <span className="flex items-center gap-1.5">
                      <Button size="sm" variant="danger" disabled={busy} onClick={() => loaded && id && opener?.remove(loaded, id, title)}>
                        <Trash2 /> Slet aftalen
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
                        Fortryd
                      </Button>
                    </span>
                  ) : (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(true)} className="text-danger-soft-fg hover:text-danger-soft-fg">
                      <Trash2 /> Slet
                    </Button>
                  )
                )}
                <span className="flex-1" />
                <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>
                  Annuller
                </Button>
                <Button size="sm" variant="primary" type="submit" disabled={!valid || busy} className={cn(busy && 'cursor-wait')}>
                  {save.isPending && <Loader2 className="animate-spin" />} Gem
                </Button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
