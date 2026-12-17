// The phone's schedule, after the phone's own calendar: a big date, a strip with
// the week's days, and one day's timeline below it. Swiping the timeline moves a
// day; past either end of the week it opens the neighbouring week (`onEdge`).
// Swiping the strip changes week.
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, Info, Lock, StickyNote } from 'lucide-react';
import { cn } from '@/lib/cn';
import { prefersReducedMotion } from '@/lib/motion';
import { CalendarPopover } from '@/components/ui/date-picker';
import { fmtTime } from '@/lib/format';
import { subjectColor } from '@/lib/subjects';
import { Skeleton } from '@/components/ui/skeleton';
import { hourRange, layoutDay, splitPerson, type Lesson } from './lessons';
import { LessonLink } from './LessonLink';
import { PRIVATE_COLOR } from './appointments';
import { CompareBlock, FreeBand, HOUR_PX, NowLine, type Day } from './WeekGrid';
import { dayKey, WEEKDAYS_LONG } from './week';

const AXIS_W = 52;
const PX_PER_MIN = HOUR_PX / 60;
const LETTERS = ['M', 'T', 'O', 'T', 'F', 'L', 'S'];
const pad = (n: number) => String(n).padStart(2, '0');
const notesText = (n: number) => `${n} ${n === 1 ? 'dagsnote' : 'dagsnoter'}`;

// ------------------------------------------------------------------ header

/**
 * The date in large type, the week's days below it. Tap a day to show it; swipe
 * the strip sideways for the previous or next week.
 */
export function PhoneDayHeader({
  days,
  selected,
  now,
  week,
  onSelect,
  onWeek,
  onNotes,
  onJump,
  actions,
  chips,
}: {
  days: Day[];
  selected: number;
  now: Date;
  week: number;
  onSelect: (index: number) => void;
  onWeek: (dir: -1 | 1) => void;
  /** A day picked in the calendar ("YYYY-MM-DD"). */
  onJump: (day: string) => void;
  onNotes: (index: number) => void;
  actions: ReactNode;
  chips?: ReactNode;
}) {
  const todayKey = dayKey(now);
  const day = days.find((d) => d.index === selected) ?? days[0];
  const isToday = dayKey(day.date) === todayKey;
  const notes = day.notes?.length ?? 0;
  const touch = useRef<{ x: number; y: number } | null>(null);
  return (
    <>
      <div className="mb-1 flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] leading-tight font-bold tracking-[-0.025em] text-fg">
            {/* The date opens a calendar to jump to any day. */}
            <CalendarPopover value={dayKey(day.date)} onChange={onJump} marked={new Set(days.map((d) => dayKey(d.date)))} label="Gå til dato">
              <button type="button" aria-label={`Gå til dato (vist: ${day.date.getDate()}. ${day.date.toLocaleDateString('da-DK', { month: 'long' })})`} className="-mx-1 inline-flex items-center gap-1 rounded-lg px-1 active:bg-surface-2">
                {day.date.getDate()}. {day.date.toLocaleDateString('da-DK', { month: 'long' })}
                <ChevronDown className="size-5 translate-y-px text-fg-subtle" />
              </button>
            </CalendarPopover>
          </h1>
          <p className={cn('mt-0.5 text-[13px] font-semibold tracking-wide uppercase', isToday ? 'text-accent' : 'text-fg-subtle')}>
            {isToday ? `I dag · ${WEEKDAYS_LONG[day.index]}` : WEEKDAYS_LONG[day.index]}
            <span className="font-medium text-fg-subtle"> · uge {week}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 pt-1">{actions}</div>
      </div>

      {/* Sticks under the top bar, as the phone's calendar keeps its week row in view. */}
      <div className="sticky top-[var(--chrome-top)] z-30 -mx-4 border-b border-border bg-bg/90 px-2 pt-2 pb-1.5 backdrop-blur-md">
        <div
          role="tablist"
          aria-label={`Uge ${week}`}
          className="flex items-center"
          onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
          onTouchEnd={(e) => {
            const start = touch.current;
            touch.current = null;
            if (!start) return;
            const dx = e.changedTouches[0].clientX - start.x;
            const dy = e.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) onWeek(dx < 0 ? 1 : -1);
          }}
        >
          <button type="button" aria-label="Forrige uge" onClick={() => onWeek(-1)} className="flex h-12 w-7 shrink-0 items-center justify-center text-fg-subtle active:text-fg">
            <ChevronLeft className="size-4" />
          </button>
          {days.map((d) => {
            const active = d.index === selected;
            const today = dayKey(d.date) === todayKey;
            return (
              <button
                key={d.index}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={d.date.toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' })}
                onClick={() => onSelect(d.index)}
                className="flex min-w-0 flex-1 flex-col items-center gap-1"
              >
                <span className={cn('text-[11px] font-semibold', today ? 'text-accent' : 'text-fg-subtle')}>{LETTERS[d.index]}</span>
                <span
                  className={cn(
                    'flex size-9 items-center justify-center rounded-full text-[17px] tabular-nums transition-colors',
                    active ? (today ? 'bg-accent font-semibold text-accent-fg' : 'bg-fg font-semibold text-bg') : today ? 'font-semibold text-accent' : 'text-fg',
                  )}
                >
                  {d.date.getDate()}
                </span>
                <span aria-hidden className={cn('size-1 rounded-full', d.notes?.length && !active ? 'bg-fg-subtle/60' : 'bg-transparent')} />
              </button>
            );
          })}
          <button type="button" aria-label="Næste uge" onClick={() => onWeek(1)} className="flex h-12 w-7 shrink-0 items-center justify-center text-fg-subtle active:text-fg">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      {(notes > 0 || chips) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {/* Day notes stay out of the way, like an all-day event: tap to read them. */}
          {notes > 0 && (
            <button
              type="button"
              onClick={() => onNotes(day.index)}
              className="flex min-h-9 w-full items-center gap-2 rounded-lg bg-surface-2 px-3 text-left text-[13.5px] text-fg-muted active:bg-surface-3"
            >
              <Info className="size-4 shrink-0 text-fg-subtle" />
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium text-fg">{notesText(notes)}</span> · {day.notes!.map((n) => n.title).join(', ')}
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-subtle" />
            </button>
          )}
          {chips}
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ timeline

/** A lesson in the day's timeline: the time on top, then what and where, on its subject's tint. */
function DayEvent({ lesson, col, cols, from }: { lesson: Lesson; col: number; cols: number; from: number }) {
  const own = lesson.private;
  const c = own ? PRIVATE_COLOR : subjectColor(lesson.hold);
  const cancelled = lesson.status === 'cancelled';
  const changed = lesson.status === 'changed';
  const height = Math.max(24, (lesson.endMin - lesson.startMin) * PX_PER_MIN - 2);
  const where = [lesson.rooms.join(', '), lesson.teachers.map((t) => splitPerson(t).code).join(', ')].filter(Boolean).join(' · ');
  const short = height < 44;
  const style: CSSProperties = {
    top: (lesson.startMin - from * 60) * PX_PER_MIN + 1,
    height,
    left: `calc(${(col / cols) * 100}% + 1px)`,
    width: `calc(${100 / cols}% - 3px)`,
    backgroundColor: c.bg,
    color: c.fg,
    ...(cancelled && { backgroundImage: `repeating-linear-gradient(135deg, transparent 0 7px, color-mix(in oklch, ${c.bar} 16%, transparent) 7px 14px)` }),
  };
  return (
    <LessonLink
      lesson={lesson}
      style={style}
      className={cn(
        'absolute flex flex-col overflow-hidden rounded-[6px] py-1 pr-2 pl-3 text-left transition-opacity active:opacity-75',
        short && 'justify-center py-0',
        changed && 'ring-2 ring-accent ring-inset',
        cancelled && 'opacity-60',
        own && 'border border-dashed border-border-strong',
      )}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: c.bar }} />
      {short ? (
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] leading-tight">
          <span className="shrink-0 tabular-nums opacity-80">{fmtTime(lesson.startDate)}</span>
          <span className={cn('min-w-0 truncate font-semibold', cancelled && 'line-through')}>{lesson.heading}</span>
          {where && <span className="min-w-0 truncate opacity-75">{where}</span>}
        </span>
      ) : (
        <>
          <span className="flex items-center gap-1.5 text-[12.5px] leading-snug tabular-nums opacity-80">
            {fmtTime(lesson.startDate)}–{fmtTime(lesson.endDate)}
            <span className="ml-auto flex shrink-0 items-center gap-1 [&_svg]:size-3.5">
              {own && <Lock aria-label="Privat aftale" />}
              {lesson.hasHomework && <BookOpen aria-label="Lektier" />}
              {lesson.hasNote && <StickyNote aria-label="Note" />}
              {changed && <span className="rounded-full bg-accent px-1.5 text-[10.5px] leading-4 font-semibold text-accent-fg">Ændret</span>}
              {cancelled && <span className="rounded-full bg-danger px-1.5 text-[10.5px] leading-4 font-semibold text-white">Aflyst</span>}
            </span>
          </span>
          <span className={cn('truncate text-[14.5px] leading-snug font-semibold', cancelled && 'line-through decoration-1')}>{lesson.heading}</span>
          {height >= 62 && where && <span className="truncate text-[12.5px] leading-snug opacity-75">{where}</span>}
          {height >= 84 && lesson.group && lesson.group !== lesson.heading && <span className="truncate text-[12.5px] leading-snug opacity-65">{lesson.group}</span>}
        </>
      )}
    </LessonLink>
  );
}

/** Shown past either end of the week while the neighbouring week opens. */
function EdgePane({ dir, week }: { dir: -1 | 1; week: number }) {
  return (
    <div aria-hidden className="flex w-full shrink-0 snap-start flex-col items-center justify-center gap-1 text-[14px] text-fg-subtle">
      {dir < 0 ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />}
      Uge {week}
    </div>
  );
}

export function SwipeDays({
  days,
  now,
  anchor,
  anchorKey,
  week,
  onAnchor,
  onEdge,
  compareName,
}: {
  days: Day[];
  now: Date;
  /** The day (Day.index) to show. */
  anchor: number;
  /** Scrolls to `anchor` when it changes: a new week, a tap in the week strip, "I dag". */
  anchorKey: string;
  /** The neighbouring weeks' numbers, for the edge panes. */
  week: { prev: number; next: number };
  onAnchor: (index: number) => void;
  onEdge: (dir: -1 | 1) => void;
  compareName?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const comparing = days.some((d) => d.compare);
  const [from, to] = hourRange(days.flatMap((d) => [...d.lessons, ...(d.compare || [])]));
  const todayKey = dayKey(now);
  const latest = useRef({ days, anchor, onAnchor, onEdge });
  latest.current = { days, anchor, onAnchor, onEdge };
  // Programmatic jumps settle quietly. A touch or wheel gesture takes ownership immediately.
  const scrollTarget = useRef<number | null>(null);
  const lastWeek = useRef<string | null>(null);

  // Position 0 is the previous week's pane, then one position per day, then the next week's pane.
  const toAnchor = (animate = false) => {
    const el = scroller.current;
    if (!el || !el.clientWidth) return;
    const { days, anchor } = latest.current;
    const target = Math.max(1, days.findIndex((d) => d.index === anchor) + 1) * el.clientWidth;
    const distance = Math.abs(el.scrollLeft - target);
    scrollTarget.current = target;
    // Adjacent days share a spatial relationship. Longer jumps land immediately.
    if (animate && !prefersReducedMotion() && distance > 1 && distance <= el.clientWidth * 1.1) {
      el.scrollTo({ left: target, behavior: 'smooth' });
    } else {
      el.scrollLeft = target;
    }
  };
  useLayoutEffect(() => {
    const week = anchorKey.split(':')[0];
    const sameWeek = lastWeek.current === week;
    lastWeek.current = week;
    toAnchor(sameWeek);
  }, [anchorKey, days.length]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout>;
    const settle = () => {
      if (!el.clientWidth) return;
      const target = scrollTarget.current;
      scrollTarget.current = null;
      if (target !== null && Math.abs(el.scrollLeft - target) < 2) return;
      const { days, onAnchor, onEdge } = latest.current;
      const pos = Math.round(el.scrollLeft / el.clientWidth);
      if (pos <= 0) onEdge(-1);
      else if (pos > days.length) onEdge(1);
      else onAnchor(days[pos - 1].index);
    };
    // Safari has no scrollend: wait for the snap to come to rest.
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(settle, 120);
    };
    const userScroll = () => { scrollTarget.current = null; };
    // Turning or unfolding the phone changes the width: keep the same day in view.
    let width = el.clientWidth;
    const resized = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      toAnchor();
    });
    resized.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('pointerdown', userScroll, { passive: true });
    el.addEventListener('wheel', userScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      resized.disconnect();
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('pointerdown', userScroll);
      el.removeEventListener('wheel', userScroll);
    };
  }, []);

  const height = (to - from) * HOUR_PX;
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    // Edge to edge, like the phone's calendar: no card around the day.
    <div className="relative -mx-4 mt-1 flex">
      <div className="relative shrink-0" style={{ width: AXIS_W, height: height + 28 }}>
        <div className="absolute inset-x-0 top-3.5" style={{ height }}>
          {hours.map((h, i) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-[11.5px] text-fg-subtle tabular-nums" style={{ top: i * HOUR_PX }}>
              {pad(h)}:00
            </span>
          ))}
          {days.some((d) => dayKey(d.date) === todayKey && d.index === anchor) && <NowLine now={now} from={from} to={to} label />}
        </div>
      </div>
      <div ref={scroller} className="flex min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <EdgePane dir={-1} week={week.prev} />
        {days.map((d) => {
          const today = dayKey(d.date) === todayKey;
          return (
            <section key={d.index} aria-label={d.date.toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' })} className="w-full shrink-0 snap-start pr-2">
              <div className="relative mt-3.5 mb-3.5" style={{ height }}>
                <div aria-hidden className="pointer-events-none absolute inset-0">
                  {hours.map((h, i) => (
                    <div key={h} className="absolute inset-x-0 border-t border-border" style={{ top: i * HOUR_PX }} />
                  ))}
                </div>
                {d.lessons.length === 0 && (
                  <p className="absolute inset-x-0 top-6 text-center text-[14px] text-fg-subtle">Ingen moduler</p>
                )}
                {(d.free || []).map((span) => (
                  <FreeBand key={span.startMin} span={span} from={from} common={comparing} />
                ))}
                <div className={cn('pointer-events-none absolute inset-y-0 left-0 [&>*]:pointer-events-auto', comparing ? 'right-[36%]' : 'right-0')}>
                  {layoutDay(d.lessons).map(({ item, col, cols }) => (
                    <DayEvent key={item.id} lesson={item} col={col} cols={cols} from={from} />
                  ))}
                </div>
                {comparing && (
                  <div className="absolute inset-y-0 right-0 left-[64%] border-l border-dashed border-border" aria-label={compareName ? `Skema for ${compareName}` : 'Sammenligning'}>
                    {(d.compare || []).map((l) => (
                      <CompareBlock key={l.id} lesson={l} from={from} />
                    ))}
                  </div>
                )}
                {today && <NowLine now={now} from={from} to={to} />}
              </div>
            </section>
          );
        })}
        <EdgePane dir={1} week={week.next} />
      </div>
    </div>
  );
}

export function SwipeDaysSkeleton() {
  return (
    <div className="-mx-4 mt-4 flex" aria-busy="true" aria-label="Indlæser skema">
      <div className="shrink-0" style={{ width: AXIS_W }} />
      <div className="flex-1 space-y-1 pr-2">
        <Skeleton className="h-[100px] rounded-[6px]" />
        <Skeleton className="h-[100px] rounded-[6px]" />
        <Skeleton className="mt-10 h-[100px] rounded-[6px]" />
        <Skeleton className="h-[64px] rounded-[6px]" />
      </div>
    </div>
  );
}
