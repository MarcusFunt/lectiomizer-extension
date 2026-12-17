import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, CalendarPlus, CalendarX2, ChevronDown, ChevronLeft, ChevronRight, Clock, Columns2, ExternalLink, Loader2, Lock, StickyNote, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { getPage } from '@/lib/lectio/client';
import { pageUrl, PATHS } from '@/lib/lectio/paths';
import { useLectioPage, useSchoolId, type Loaded } from '@/lib/lectio/query';
import { readDayNotes, readSchedule } from '@/lib/lectio/readers/schedule.js';
import { Page, PageHeader, usePageBar } from '@/components/ui/page';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { canUseScheduleShortcut } from './schedule-shortcuts';
import { CalendarPopover, parseDay } from '@/components/ui/date-picker';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { Skeleton } from '@/components/ui/skeleton';
import { toLessons, dominant, modulesOnly, appointmentId, type Lesson, type RawLesson } from './lessons';
import { AppointmentProvider, defaultStart, useAppointmentOpener, useDeletingAppointments } from './appointments';
import { WeekGrid, WeekGridSkeleton, type Day } from './WeekGrid';
import { DayNotesSheet, HiddenNotesBadge, useDayNotesMode, type DayNote, type NotesControl } from './day-notes';
import { PhoneDayHeader, SwipeDays, SwipeDaysSkeleton } from './SwipeDays';
import { useDarkClass, useNow } from './hooks';
import { inSchoolYear, isPastTerm, sameDayIn, schoolYearOf, termLabel } from '@/lib/lectio/term';
import { useSwitchTerm, useTerm } from '@/lib/lectio/useTerm';
import { addDays, dayKey, fmtRange, mondayOf, parseWeekParam, relativeWeek, sameWeek, shiftWeek, weekDates, weekOf, weekParam, weekPath, type WeekRef } from './week';
import { commonFree, gapsOfDay } from './free-time';
import { holdChoices, splitHidden } from './hidden-holds';
import { ComparePicker, HiddenBadge, ScheduleMenu, meetText, useAssignments, useCompare, useHiddenHolds, useIcsExport, useNextSchoolDay } from './extras';
import './print.css';

const read = readSchedule as (doc: Document) => RawLesson[];
const NONE: string[] = [];

/** Keep the entrance direction stable for the lifetime of this week's view. */
function WeekTransition({ direction, children, className }: { direction: number; children: ReactNode; className?: string }) {
  const [entry] = useState(direction);
  return (
    <div data-direction={entry > 0 ? 'forward' : entry < 0 ? 'back' : 'initial'} className={cn('week-enter', className)}>
      {children}
    </div>
  );
}
/** The phone keeps day notes in a sheet: the week grid (on an unfolded phone) shows none. */
const NOTES_OFF: NotesControl = { mode: 'hidden', set: () => {} };
/** Warm the cache for neighbouring weeks (same key shape as useLectioPage). */
function usePrefetchWeeks(base: string, center: WeekRef | null) {
  const client = useQueryClient();
  const school = useSchoolId();
  useEffect(() => {
    if (!center) return;
    const id = setTimeout(() => {
      for (const n of [1, -1]) {
        const url = pageUrl(school, weekPath(base, shiftWeek(center, n)));
        client.prefetchQuery<Loaded<RawLesson[]>>({
          queryKey: ['lectio', url, readSchedule.name],
          queryFn: async () => {
            const doc = await getPage(url);
            return { doc, data: read(doc), url };
          },
          staleTime: 60_000,
        });
      }
    }, 250);
    return () => clearTimeout(id);
  }, [client, school, base, center?.week, center?.year]);
}

export default function SchedulePage() {
  // The phone shows the date large instead of "Skema" (PhoneDayHeader).
  usePageBar({ heading: false });
  return (
    <Page wide>
      <AppointmentProvider>
        {/* In the phone app the top bar already says "Skema". */}
        <WeekSchedule base={PATHS.schedule} eyebrow={isMobile ? undefined : 'Skema'} own />
      </AppointmentProvider>
    </Page>
  );
}

/**
 * A week of a Lectio schedule (SkemaNy.aspx): your own, or a student's,
 * teacher's or room's when `base` carries ?type=…. The week lives in ?week=.
 */
export function WeekSchedule({ base, eyebrow, emptyText, keys = true, own = false }: { base: string; eyebrow?: ReactNode; emptyText?: (week: number) => string; keys?: boolean; /** The student's own schedule: extras such as compare, hidden holds, workload, export. */ own?: boolean }) {
  useDarkClass(); // subject colours depend on the theme
  const now = useNow();
  const school = useSchoolId();
  const [params, setParams] = useSearchParams();
  const term = useTerm();
  const past = isPastTerm(term, now);
  // Lectio only shows weeks of the chosen school year. In an earlier year, open
  // the same week of that year instead of today's (which Lectio would replace
  // with an empty week 31).
  const home: WeekRef = past ? weekOf(sameDayIn(term!.year, now)) : weekOf(now);
  const requested = parseWeekParam(params.get('week')) ?? (past ? home : null);
  const path = weekPath(base, requested);
  const { data, isPending, error, refetch } = useLectioPage(path, read);

  // Private appointments being deleted in the background are gone already.
  const deleting = useDeletingAppointments();
  const allLessons = useMemo(() => toLessons(data?.data).filter((l) => !deleting.has(appointmentId(l) ?? '')), [data, deleting]);
  const notesByDay = useMemo(() => {
    const map = new Map<string, DayNote[]>();
    if (data?.doc) for (const n of readDayNotes(data.doc) as DayNote[]) map.set(n.date, [...(map.get(n.date) || []), n]);
    return map;
  }, [data]);
  const current = weekOf(now);
  // Without ?week Lectio picks the week (normally the current one); follow
  // whatever week its lessons are in so the header matches what we show.
  const shown: WeekRef = requested ?? (allLessons.length ? weekOf(dominant(allLessons, (l) => weekParam(weekOf(l.startDate)))!.startDate) : current);
  const dates = weekDates(shown);
  const weekKeys = new Set(dates.map(dayKey));

  // Own schedule only: hidden holds, comparing with someone, workload, next school day.
  const holds = useHiddenHolds();
  const hiddenHolds = own ? holds.hidden : NONE;
  const split = useMemo(() => splitHidden(allLessons, hiddenHolds), [allLessons, hiddenHolds]);
  const lessons = split.shown;
  const hiddenInWeek = split.hidden.filter((l) => weekKeys.has(l.day)).length;
  const compare = useCompare(mondayOf(shown), own);
  const comparing = own && !!compare.person && !!compare.lessons;
  const assignments = useAssignments(own && !past);
  const [picking, setPicking] = useState(false);
  const ics = useIcsExport({ hidden: hiddenHolds, assignments: assignments.items });

  const days: Day[] = useMemo(() => {
    const byDay = new Map<string, Lesson[]>();
    for (const l of lessons) byDay.set(l.day, [...(byDay.get(l.day) || []), l]);
    const otherByDay = new Map<string, Lesson[]>();
    if (comparing) for (const l of compare.lessons!) otherByDay.set(l.day, [...(otherByDay.get(l.day) || []), l]);
    return dates
      .map((date, index) => {
        const key = dayKey(date);
        const mine = byDay.get(key) || [];
        const other = comparing ? otherByDay.get(key) || [] : undefined;
        return {
          date,
          index,
          lessons: mine,
          compare: other,
          free: !own ? undefined : other ? commonFree(modulesOnly(mine), modulesOnly(other)) : gapsOfDay(modulesOnly(mine)),
          load: own && assignments.load ? (assignments.load.get(key) ?? null) : undefined,
          notes: notesByDay.get(key),
        };
      })
      .filter((d) => d.index < 5 || d.lessons.length > 0 || !!d.compare?.length);
  }, [lessons, shown.week, shown.year, comparing, compare.lessons, own, assignments.load, notesByDay]);
  const inWeek = days.flatMap((d) => d.lessons);
  const notesMode = useDayNotesMode();
  const notesInWeek = days.reduce((n, d) => n + (d.notes?.length || 0), 0);
  const nextDay = useNextSchoolDay(sameWeek(shown, current) && data ? lessons : null, now, hiddenHolds, own && !past);

  usePrefetchWeeks(base, data ? shown : null);

  const go = useCallback(
    (n: number) => {
      setParams((p) => { const next = new URLSearchParams(p); next.set('week', weekParam(shiftWeek(shown, n))); return next; }, { replace: true });
    },
    [shown.week, shown.year, setParams],
  );
  const isCurrent = sameWeek(shown, home);
  const goToday = useCallback(() => {
    if (!isCurrent) setParams((p) => { const next = new URLSearchParams(p); next.set('week', weekParam(home)); return next; }, { replace: true });
  }, [isCurrent, home.week, home.year, setParams]);
  // The week's Thursday decides its school year (as for ISO weeks).
  const weekYear = schoolYearOf(addDays(mondayOf(shown), 3));
  const outsideTerm = !!term && !inSchoolYear(term.year, addDays(mondayOf(shown), 3));
  const lastVisibleWeek = useRef<number | null>(null);
  const weekStart = mondayOf(shown).getTime();
  const weekVisible = !error && !isPending;
  const direction = lastVisibleWeek.current === null ? 0 : Math.sign(weekStart - lastVisibleWeek.current);
  useLayoutEffect(() => {
    if (weekVisible) lastVisibleWeek.current = weekStart;
  }, [weekVisible, weekStart]);
  const switcher = useSwitchTerm();

  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      if (!canUseScheduleShortcut(e)) return;
      if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 't' || e.key === 'T') goToday();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, goToday, keys]);

  // Narrow screens: one day at a time, swiped through. `picked` is the day in view; index -1 is the
  // week's last day (swiping back into the previous week). Default: today, else the first day with lessons.
  const [picked, setPicked] = useState<{ week: string; index: number } | null>(null);
  const [jump, setJump] = useState(0);
  const todayIdx = days.find((d) => dayKey(d.date) === dayKey(now))?.index;
  const fallback = todayIdx ?? days.find((d) => d.lessons.length)?.index ?? days[0].index;
  const selected =
    picked && picked.week === weekParam(shown)
      ? picked.index < 0
        ? days[days.length - 1].index
        : days.some((d) => d.index === picked.index)
          ? picked.index
          // A day the week doesn't show (a free weekend): the last shown day before it.
          : (days.filter((d) => d.index < picked.index).at(-1)?.index ?? fallback)
      : fallback;
  const selectedDay = days.find((d) => d.index === selected) ?? days[0];
  const onEdge = (dir: -1 | 1) => {
    setPicked({ week: weekParam(shiftWeek(shown, dir)), index: dir < 0 ? -1 : 0 });
    setJump((n) => n + 1);
    go(dir);
  };
  const jumpToday = () => {
    setPicked(null);
    setJump((n) => n + 1);
    goToday();
  };
  /** A tap in the week strip. */
  const showDay = (index: number) => {
    setPicked({ week: weekParam(shown), index });
    setJump((n) => n + 1);
  };
  /** A swipe on the week strip: the same weekday in the other week. */
  const changeWeek = (dir: -1 | 1) => {
    setPicked({ week: weekParam(shiftWeek(shown, dir)), index: selected });
    setJump((n) => n + 1);
    go(dir);
  };
  /** A day picked in the calendar: its week, and on the phone that day. */
  const jumpTo = (key: string) => {
    const date = parseDay(key);
    if (!date) return;
    const ref = weekOf(date);
    setPicked({ week: weekParam(ref), index: (date.getDay() + 6) % 7 });
    setJump((n) => n + 1);
    if (!sameWeek(ref, shown)) setParams((p) => { const next = new URLSearchParams(p); next.set('week', weekParam(ref)); return next; }, { replace: true });
  };
  const [notesFor, setNotesFor] = useState<number | null | undefined>(undefined);

  const visibleRange = fmtRange(days[0].date, days[days.length - 1].date);
  const rel = relativeWeek(shown, now);
  const appointments = inWeek.filter((l) => l.private).length;
  const modules = inWeek.length - appointments;
  const opener = useAppointmentOpener();
  const changed = inWeek.filter((l) => l.status === 'changed').length;
  const cancelled = inWeek.filter((l) => l.status === 'cancelled').length;
  const homework = inWeek.filter((l) => l.hasHomework && l.status !== 'cancelled').length;
  const lectioUrl = pageUrl(school, weekPath(base, shown));
  const compareChip = own && compare.person && (
    <span className={cn('inline-flex h-6 items-center gap-1.5 rounded-full pr-1 pl-2.5 text-[12px] font-medium mobile:h-auto mobile:min-h-8 mobile:py-1 mobile:text-[13px] print:pr-2.5', compare.error ? 'bg-danger-soft text-danger-soft-fg' : 'bg-success-soft text-success-soft-fg')}>
      {compare.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Columns2 className="size-3.5" />}
      {compare.error ? `${compare.name}s skema kunne ikke hentes` : compare.isPending ? `Henter ${compare.name}s skema…` : `Sammenlignet med ${compare.name} · grøn: I har begge fri`}
      <button type="button" onClick={() => compare.set(null)} aria-label="Stop sammenligning" title="Stop sammenligning" className="rounded-full p-0.5 hover:bg-surface/60 mobile:p-1.5 print:hidden">
        <X className="size-3.5" />
      </button>
    </span>
  );

  return (
    <div className={cn(own && 'lx-schedule-print')}>
      {isMobile ? (
        // The phone, after its own calendar: the date large, the week's days below; a new appointment and Lectio are in the menu.
        <PhoneDayHeader
          days={days}
          selected={selected}
          now={now}
          week={shown.week}
          onSelect={showDay}
          onWeek={changeWeek}
          onNotes={setNotesFor}
          onJump={jumpTo}
          chips={
            (past || (own && holds.hidden.length > 0) || compareChip) && (
              <>
                {past && <Badge tone="warning">{termLabel(term!.year)}</Badge>}
                {own && <HiddenBadge count={hiddenInWeek} hidden={holds.hidden} onToggle={holds.toggle} onShowAll={() => holds.show('all')} />}
                {compareChip}
              </>
            )
          }
          actions={
          <>
          {(!isCurrent || (todayIdx != null && selected !== todayIdx)) && (
            <Button variant="secondary" size="sm" onClick={jumpToday} className="mr-0.5">
              I dag
            </Button>
          )}
          {own ? (
            <ScheduleMenu
              holds={holdChoices(allLessons.filter((l) => weekKeys.has(l.day)), holds.hidden)}
              hidden={holds.hidden}
              onToggleHold={holds.toggle}
              comparing={!!compare.person}
              onCompare={compare.set}
              onSearch={() => setPicking(true)}
              onExport={ics.run}
              exporting={ics.busy}
              onAppointment={opener && !past ? () => opener.open({ start: defaultStart(selectedDay?.date ?? null, now) }) : undefined}
              lectioUrl={lectioUrl}
            />
          ) : (
            <Button variant="ghost" size="icon" asChild aria-label="Åbn i Lectio">
              <a href={lectioUrl} target="_blank" rel="noreferrer">
                <ExternalLink />
              </a>
            </Button>
          )}
          </>
          }
        />
      ) : (
      <PageHeader
        eyebrow={eyebrow}
        title={
          <span className="flex items-center gap-3">
            <CalendarPopover value={dayKey(selectedDay.date)} onChange={jumpTo} marked={weekKeys} label="Gå til dato">
              <button
                type="button"
                title="Gå til dato"
                aria-label={`Uge ${shown.week}, gå til dato`}
                className="-mx-1.5 inline-flex items-center gap-1 rounded-lg px-1.5 tabular-nums transition-colors outline-none hover:bg-surface-2 focus-visible:ring-3 focus-visible:ring-accent/25 data-[state=open]:bg-surface-2 print:pointer-events-none"
              >
                Uge {shown.week}
                <ChevronDown className="size-5 translate-y-px text-fg-subtle print:hidden" />
              </button>
            </CalendarPopover>
            {past ? (
              <Badge tone="warning" className="translate-y-px">{termLabel(term!.year)}</Badge>
            ) : (
              rel && <Badge tone={rel === 'Denne uge' ? 'accent' : 'neutral'} className="translate-y-px">{rel}</Badge>
            )}
          </span>
        }
        description={
          <>
            <span className="tabular-nums">{visibleRange}</span>
            {nextDay && (
              <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-fg-subtle tabular-nums">
                <Clock className="size-3.5" /> {meetText(nextDay, now)}
              </span>
            )}
          </>
        }
        actions={
          <div className="flex items-center gap-2 print:hidden">
            {opener && !past && (
              <Button variant="ghost" size="icon" title="Ny privat aftale (eller dobbeltklik i skemaet)" aria-label="Ny privat aftale" onClick={() => opener.open({ start: defaultStart(selectedDay?.date ?? null, now) })}>
                <CalendarPlus />
              </Button>
            )}
            {own && (
              <ScheduleMenu
                holds={holdChoices(allLessons.filter((l) => weekKeys.has(l.day)), holds.hidden)}
                hidden={holds.hidden}
                onToggleHold={holds.toggle}
                comparing={!!compare.person}
                onCompare={compare.set}
                onSearch={() => setPicking(true)}
                onExport={ics.run}
                exporting={ics.busy}
              />
            )}
            <Button variant="ghost" size="icon" asChild title="Åbn i Lectio" aria-label="Åbn i Lectio">
              <a href={pageUrl(school, weekPath(base, shown))} target="_blank" rel="noreferrer">
                <ExternalLink />
              </a>
            </Button>
            <div className="flex items-center rounded-lg border border-border bg-surface p-0.5 shadow-card">
              <Button variant="ghost" size="icon-sm" aria-label="Forrige uge" title="Forrige uge (←)" onClick={() => go(-1)}>
                <ChevronLeft />
              </Button>
              <Button variant="ghost" size="sm" onClick={goToday} disabled={isCurrent} title={past ? `Samme uge i ${termLabel(term!.year)} (T)` : 'Gå til i dag (T)'} className="px-3">
                I dag
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Næste uge" title="Næste uge (→)" onClick={() => go(1)}>
                <ChevronRight />
              </Button>
            </div>
          </div>
        }
      />
      )}
      {own && <ComparePicker open={picking} onOpenChange={setPicking} onPick={(f) => compare.set(f)} />}
      {ics.message && (
        <p role="status" className={cn('-mt-3 mb-4 flex items-center gap-2 text-[13px] print:hidden', ics.error ? 'text-danger-soft-fg' : 'text-fg-muted')}>
          {ics.busy && <Loader2 className="size-3.5 animate-spin" />}
          {ics.message}
          {!ics.busy && (
            <button type="button" onClick={ics.dismiss} aria-label="Luk" className="rounded p-0.5 text-fg-subtle hover:bg-surface-2 hover:text-fg mobile:-my-2 mobile:p-2.5">
              <X className="size-3.5" />
            </button>
          )}
        </p>
      )}

      {error ? (
        <Card>
          <ErrorState error={error} onRetry={() => refetch()} href={pageUrl(school, path)} />
        </Card>
      ) : isPending ? (
        <>
          <div className={cn('mb-4 hidden gap-2', !isMobile && 'md:flex')}>
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <div className="hidden md:block mobile:fold:block">
            <WeekGridSkeleton />
          </div>
          <div className="md:hidden mobile:fold:hidden">
            <SwipeDaysSkeleton />
          </div>
        </>
      ) : inWeek.length === 0 && outsideTerm ? (
        <WeekTransition key={weekParam(shown)} direction={direction}>
        <Card>
          <EmptyState
            icon={<CalendarX2 />}
            title={`Uge ${shown.week} hører til skoleåret ${termLabel(weekYear)}`}
            description={`Lectio viser kun uger fra det valgte skoleår, ${termLabel(term!.year)}.`}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {term!.options.some((o) => o.year === weekYear) && (
                  <Button size="sm" disabled={switcher.isPending} onClick={() => switcher.mutate(weekYear)}>
                    Skift til {termLabel(weekYear)}
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={goToday}>
                  Gå til uge {home.week}
                </Button>
              </div>
            }
          />
        </Card>
        </WeekTransition>
      ) : inWeek.length === 0 && !isMobile ? (
        // The phone shows the empty days instead, so swiping on to other weeks still works.
        <WeekTransition key={weekParam(shown)} direction={direction}>
        <Card>
          <EmptyState
            icon={<CalendarX2 />}
            title="Ingen moduler denne uge"
            description={
              (emptyText ? emptyText(shown.week) : `Der er ikke noget på dit skema i uge ${shown.week}.`) +
              (hiddenInWeek ? ` ${hiddenInWeek} ${hiddenInWeek === 1 ? 'modul er' : 'moduler er'} skjult.` : '')
            }
            action={
              (hiddenInWeek > 0 || !isCurrent) && (
                <div className="flex flex-wrap justify-center gap-2">
                  {hiddenInWeek > 0 && (
                    <Button size="sm" variant="secondary" onClick={() => holds.show('all')}>
                      Vis skjulte hold
                    </Button>
                  )}
                  {!isCurrent && (
                    <Button size="sm" onClick={goToday}>
                      Gå til denne uge
                    </Button>
                  )}
                </div>
              )
            }
          />
        </Card>
        </WeekTransition>
      ) : (
        <>
          <div className={cn('mb-4 flex flex-wrap items-center gap-x-2 gap-y-2', isMobile && 'hidden')}>
            <Badge tone="outline" className="tabular-nums">
              {modules - cancelled} moduler
            </Badge>
            {appointments > 0 && (
              <Badge tone="neutral" className="tabular-nums">
                <Lock /> {appointments} {appointments === 1 ? 'privat aftale' : 'private aftaler'}
              </Badge>
            )}
            {changed > 0 && <Badge tone="accent" className="tabular-nums">{changed} ændret</Badge>}
            {cancelled > 0 && <Badge tone="danger" className="tabular-nums">{cancelled} aflyst</Badge>}
            {homework > 0 && (
              <Badge tone="info" className="tabular-nums">
                <BookOpen /> {homework} med lektier
              </Badge>
            )}
            <HiddenNotesBadge count={notesInWeek} control={notesMode} />
            {own && <HiddenBadge count={hiddenInWeek} hidden={holds.hidden} onToggle={holds.toggle} onShowAll={() => holds.show('all')} />}
            {compareChip}
            <span className="ml-auto hidden items-center gap-3 text-[12px] text-fg-subtle lg:flex">
              <span className="inline-flex items-center gap-1"><BookOpen className="size-3.5" /> Lektier</span>
              <span className="inline-flex items-center gap-1"><StickyNote className="size-3.5" /> Note</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] ring-2 ring-accent" /> Ændret</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-fg-subtle/40" /> Aflyst</span>
              <span className="text-fg-subtle/80 print:hidden">← → skifter uge</span>
            </span>
          </div>
          {/* The week grid needs about 600px: the browser from md up, and a foldable's inner screen.
              Both views stay mounted, so folding keeps the picked day and the week. */}
          <WeekTransition key={weekParam(shown)} direction={direction} className="lx-print-grid hidden md:block mobile:fold:block">
            <WeekGrid days={days} now={now} compareName={comparing ? compare.name : undefined} notes={isMobile ? NOTES_OFF : notesMode} />
          </WeekTransition>
          <div className="lx-print-agenda content-reveal md:hidden mobile:fold:hidden">
            <SwipeDays
              days={days}
              now={now}
              anchor={selected}
              anchorKey={`${weekParam(shown)}:${jump}`}
              week={{ prev: shiftWeek(shown, -1).week, next: shiftWeek(shown, 1).week }}
              onAnchor={(index) => setPicked((p) => (p?.week === weekParam(shown) && p.index === index ? p : { week: weekParam(shown), index }))}
              onEdge={onEdge}
              compareName={comparing ? compare.name : undefined}
            />
          </div>
        </>
      )}
      <DayNotesSheet days={days} open={notesFor !== undefined} onOpenChange={(open) => !open && setNotesFor(undefined)} focus={notesFor} />
    </div>
  );
}
