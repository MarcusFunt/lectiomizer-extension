// Lectio Wrapped: the school year as a story of slides (Story.tsx), in the
// spirit of Spotify Wrapped. Opened from the menu, the command palette, or by
// itself from the front page in May (WrappedBanner.tsx).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { LoaderCircle, Play, RotateCcw } from 'lucide-react';
import { canGoBack } from '@/lib/nav';
import { PATHS } from '@/lib/lectio/paths';
import { useAccount, useLectioPage } from '@/lib/lectio/query';
import { readAssignments } from '@/lib/lectio/readers/assignments.js';
import { readAbsence } from '@/lib/lectio/readers/absence.js';
import { schoolYearOf, termLabel } from '@/lib/lectio/term';
import { useTermOptions } from '@/lib/lectio/useTerm';
import type { AssignmentsData } from '@/features/assignments/model';
import type { AbsenceData } from '@/features/absence/absence-utils';
import { mondayOf } from '@/features/schedule/week';
import { read as readMessages } from '@/features/messages/data';
import { listPath } from '@/features/messages/model';
import type { MessagesData } from '@/features/messages/types';
import { absenceStat, absenceTimeline, assignmentStats, lessonStats, messageStats, persona } from './stats';
import { useYearLessons } from './useYearLessons';
import { Rise, Story, type Slide } from './Story';
import { buildSlides, fitSize, THEMES, type WrappedData } from './slides';
import { markWrappedSeen } from './WrappedBanner';

const readAssignmentsTyped = readAssignments as (doc: Document) => AssignmentsData;
const readAbsenceTyped = readAbsence as (doc: Document) => AbsenceData;

const monthYear = (d: Date) => d.toLocaleDateString('da-DK', { month: 'short', year: 'numeric' });

export default function WrappedPage() {
  const navigate = useNavigate();
  const now = useMemo(() => new Date(), []);
  const term = useTermOptions();
  const account = useAccount();
  const year = term?.year ?? schoolYearOf(now);
  const ready = account.isSuccess || account.isError;
  const owner = account.data?.data.elevId ?? null;
  const [run, setRun] = useState(0);
  const [started, setStarted] = useState(false);

  const schedule = useYearLessons(year, owner, ready, now);
  const assignments = useLectioPage(PATHS.assignments, readAssignmentsTyped);
  const absence = useLectioPage(PATHS.absence, readAbsenceTyped);
  const inbox = useLectioPage<MessagesData>(listPath(null), readMessages);
  // "Egne beskeder": the threads the student started (tells us who the student is in the inbox).
  const ownMessages = useLectioPage<MessagesData>(listPath('-10'), readMessages);

  useEffect(() => void markWrappedSeen(year), [year]);

  const close = useCallback(() => (canGoBack() ? navigate(-1) : navigate('/', { replace: true })), [navigate]);

  const first = schedule.weeks[0] ? mondayOf(schedule.weeks[0]) : now;
  const last = new Date(Math.min(now.getTime(), new Date(year + 1, 6, 31).getTime()));
  const period = `${monthYear(first)} – ${monthYear(last)}`;

  const data = useMemo<WrappedData | null>(() => {
    if (!schedule.lessons) return null;
    const lessons = lessonStats(schedule.lessons, now);
    const away = absence.data ? absenceStat(absence.data.data) : null;
    const rows = absence.data ? [...(absence.data.data.history?.rows || []), ...(absence.data.data.missing?.rows || [])] : null;
    const timeline = rows ? absenceTimeline(rows, lessons, year) : null;
    const tasks = assignments.data ? assignmentStats(assignments.data.data.assignments, year) : null;
    const inboxRows = inbox.data?.data.messages;
    const messages = inboxRows ? messageStats(inboxRows, ownMessages.data?.data.messages || [], year, now) : null;
    return {
      year: termLabel(year),
      period,
      lessons,
      tasks,
      away,
      timeline,
      messages,
      persona: persona({ lessons, absencePercent: away?.percent ?? null, tasks, messages, timeline }),
    };
  }, [schedule.lessons, assignments.data, absence.data, inbox.data, ownMessages.data, year, period, now]);

  // Wait for the small pages too, so no slide appears halfway through the story.
  const settled = !assignments.isPending && !absence.isPending && !inbox.isPending && !ownMessages.isPending;
  const empty = !!data && data.lessons.held === 0 && data.lessons.cancelled === 0;
  const canStart = !!data && settled && !empty;

  const slides: Slide[] = useMemo(() => {
    const intro: Slide = {
      id: 'intro',
      theme: THEMES.violet,
      duration: 0,
      content: (
        <Intro
          year={termLabel(year)}
          period={period}
          done={schedule.done}
          total={schedule.weeks.length}
          failed={schedule.failed}
          empty={empty}
          canStart={canStart}
          onRetry={schedule.retry}
          onRefresh={schedule.refresh}
          onStart={() => setStarted(true)}
        />
      ),
    };
    if (!started || !data) return [intro];
    return buildSlides(data, {
      onReplay: () => setRun((r) => r + 1),
      onClose: close,
    });
  }, [started, data, year, period, schedule.done, schedule.weeks.length, schedule.failed, schedule.retry, schedule.refresh, empty, canStart, close]);

  return <Story key={`${run}-${started}`} slides={slides} onClose={close} label={`Lectio Wrapped ${termLabel(year)}`} />;
}

function Intro(props: {
  year: string;
  period: string;
  done: number;
  total: number;
  failed: number;
  empty: boolean;
  canStart: boolean;
  onRetry: () => void;
  onRefresh: () => void;
  onStart: () => void;
}) {
  const { year, period, done, total, failed, empty, canStart } = props;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col justify-center gap-4">
        <Rise>
          <p className="text-[clamp(17px,5.2cqw,24px)] font-semibold">Dit skoleår er pakket ind</p>
        </Rise>
        <div className="wr-pop" style={{ animationDelay: '200ms' }}>
          <p className="leading-[0.85] font-black tracking-[-0.05em]" style={{ color: THEMES.violet.accent, fontSize: fitSize(year, 24) }}>
            {year}
          </p>
        </div>
        <Rise delay={500}>
          <p className="text-[clamp(15px,4.4cqw,19px)] font-medium opacity-85">{period}</p>
        </Rise>
      </div>

      <Rise delay={700} className="space-y-3">
        {failed > 0 ? (
          <>
            <p className="text-[14px] opacity-90">{failed === 1 ? 'En uge' : `${failed} uger`} af skemaet kunne ikke hentes fra Lectio.</p>
            <button type="button" onClick={props.onRetry} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[15px] font-bold text-[#2a0f5c] [&_svg]:size-4">
              <RotateCcw /> Prøv igen
            </button>
          </>
        ) : empty ? (
          <p className="text-[15px] opacity-90">Der er ingen afholdte moduler i {year} at tælle endnu. Kig forbi igen senere på året.</p>
        ) : canStart ? (
          <button
            type="button"
            onClick={props.onStart}
            autoFocus
            className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-white text-[16px] font-extrabold text-[#2a0f5c] shadow-[0_10px_30px_-10px_rgb(0_0_0/0.5)] transition hover:scale-[1.02] active:scale-[0.98] [&_svg]:size-5 [&_svg]:fill-current"
          >
            <Play /> Afspil dit år
          </button>
        ) : (
          <div aria-busy="true">
            <p className="flex items-center gap-2 text-[14px] font-semibold">
              <LoaderCircle className="size-4 animate-spin" /> Vi samler dit år …
            </p>
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Uger hentet">
              <div className="h-full rounded-full bg-white transition-[width] duration-300" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 text-[12.5px] tabular-nums opacity-75">
              {done} af {total} uger. Færdige uger huskes, så det går hurtigere næste gang.
            </p>
          </div>
        )}
        {(failed > 0 || empty || canStart) && (
          <button type="button" onClick={props.onRefresh} className="flex items-center gap-2 text-[13px] font-semibold underline underline-offset-4 opacity-85 [&_svg]:size-4">
            <RotateCcw /> Opdater skema
          </button>
        )}
      </Rise>
    </div>
  );
}
