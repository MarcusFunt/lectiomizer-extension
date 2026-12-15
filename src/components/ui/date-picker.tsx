// A date field that opens a month calendar (in the manner of shadcn's date
// picker) instead of the browser's own. Values are local "YYYY-MM-DD", as with
// <input type="date">.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Popover } from 'radix-ui';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { clearOfBars } from '@/lib/platform';
import { WEEKDAYS, dayKey, monthGrid, monthLabel } from '@/features/assignments/calendar';

/** "2026-12-13" → a local Date, or null. */
export const parseDay = (value: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d: Date, n: number) => {
  // The same day in the other month, or its last day (31 January → 28 February).
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
};
/** "lørdag d. 13. december 2026" */
const fmtFull = (d: Date) => d.toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** "lør. 13. dec. 2026" */
const fmtShort = (d: Date) => d.toLocaleDateString('da-DK', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export function Calendar({
  value,
  onSelect,
  min,
  marked,
}: {
  value: string;
  onSelect: (value: string) => void;
  min?: string;
  /** Days drawn on a soft background, such as the week on screen. */
  marked?: ReadonlySet<string>;
}) {
  const today = useMemo(() => new Date(), []);
  const selected = parseDay(value);
  const [focus, setFocus] = useState<Date>(() => selected ?? today);
  const shown = { year: focus.getFullYear(), month: focus.getMonth() };
  const weeks = useMemo(() => monthGrid(shown.year, shown.month), [shown.year, shown.month]);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const focusKey = dayKey(focus);

  // Keyboard moves the focus with it; the first render leaves it to the popover (autofocus below).
  useEffect(() => {
    if (!moved.current) return;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focusKey}"]`)?.focus();
  }, [focusKey]);

  const move = (d: Date) => {
    moved.current = true;
    setFocus(d);
  };
  const go = (delta: number) => {
    moved.current = false;
    setFocus((f) => addMonths(f, delta));
  };
  const keys = (e: KeyboardEvent) => {
    const steps: Record<string, () => Date> = {
      ArrowLeft: () => addDays(focus, -1),
      ArrowRight: () => addDays(focus, 1),
      ArrowUp: () => addDays(focus, -7),
      ArrowDown: () => addDays(focus, 7),
      PageUp: () => addMonths(focus, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focus, e.shiftKey ? 12 : 1),
      Home: () => addDays(focus, -((focus.getDay() + 6) % 7)),
      End: () => addDays(focus, 6 - ((focus.getDay() + 6) % 7)),
    };
    const step = steps[e.key];
    if (!step) return;
    e.preventDefault();
    move(step());
  };

  return (
    <div className="w-[17.5rem] p-3 select-none mobile:w-[20rem]">
      <div className="mb-2 flex items-center gap-1">
        <button type="button" aria-label="Forrige måned" onClick={() => go(-1)} className={navButton}>
          <ChevronLeft className="size-4" />
        </button>
        <div className="flex-1 text-center text-[13.5px] font-semibold text-fg first-letter:uppercase" aria-live="polite">
          {monthLabel(shown.year, shown.month)}
        </div>
        <button type="button" aria-label="Næste måned" onClick={() => go(1)} className={navButton}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div role="grid" aria-label={monthLabel(shown.year, shown.month)} ref={grid} onKeyDown={keys}>
        <div role="row" className="grid grid-cols-7">
          {WEEKDAYS.map((d) => (
            <div key={d} role="columnheader" aria-label={d} className="pb-1 text-center text-[11.5px] font-medium text-fg-subtle">
              {d.slice(0, 2)}
            </div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0].key} role="row" className="grid grid-cols-7">
            {week.map((cell) => {
              const isSelected = cell.key === value;
              const isToday = cell.key === dayKey(today);
              const disabled = !!min && cell.key < min;
              return (
                <div key={cell.key} role="gridcell" aria-selected={isSelected} className="p-px">
                  <button
                    type="button"
                    data-day={cell.key}
                    tabIndex={cell.key === focusKey ? 0 : -1}
                    disabled={disabled}
                    aria-label={fmtFull(cell.date)}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => onSelect(cell.key)}
                    className={cn(
                      'relative flex aspect-square w-full items-center justify-center rounded-md text-[13px] tabular-nums outline-none transition-colors mobile:text-[14.5px]',
                      'focus-visible:ring-3 focus-visible:ring-accent/25 disabled:pointer-events-none disabled:opacity-35',
                      isSelected
                        ? 'bg-accent font-semibold text-accent-fg hover:bg-accent-hover'
                        : cn(
                            'hover:bg-surface-2',
                            cell.inMonth ? 'text-fg' : 'text-fg-subtle/70',
                            marked?.has(cell.key) && 'bg-surface-2',
                            isToday && 'bg-accent-soft font-semibold text-accent-soft-fg',
                          ),
                    )}
                  >
                    {cell.date.getDate()}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-end border-t border-border pt-2">
        <button
          type="button"
          disabled={!!min && dayKey(today) < min}
          onClick={() => onSelect(dayKey(today))}
          className="rounded-md px-2 py-1 text-[12.5px] font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-40 mobile:px-3 mobile:py-2 mobile:text-[14px]"
        >
          I dag
        </button>
      </div>
    </div>
  );
}

const navButton = 'flex size-7 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg outline-none focus-visible:ring-3 focus-visible:ring-accent/25 mobile:size-10';

/** Opens a Calendar under `children`: the trigger, an element that takes a ref and props. */
export function CalendarPopover({
  value,
  onChange,
  min,
  marked,
  label,
  align = 'start',
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  marked?: ReadonlySet<string>;
  /** Accessible name of the calendar card. */
  label?: string;
  align?: 'start' | 'center' | 'end';
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align={align}
          sideOffset={6}
          collisionPadding={clearOfBars(12)}
          aria-label={label}
          onOpenAutoFocus={(e) => {
            // Focus the chosen day, not the first button in the card.
            e.preventDefault();
            (e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>('[data-day][tabindex="0"]')?.focus();
          }}
          className="z-50 rounded-xl border border-border bg-surface text-fg shadow-pop outline-none animate-pop"
        >
          <Calendar
            value={value}
            min={min}
            marked={marked}
            onSelect={(v) => {
              onChange(v);
              setOpen(false);
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** A form field that shows the date and opens a Calendar under it. */
export function DatePicker({
  value,
  onChange,
  min,
  className,
  'aria-label': ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  className?: string;
  'aria-label'?: string;
}) {
  const date = parseDay(value);
  return (
    <CalendarPopover value={value} onChange={onChange} min={min} label={ariaLabel}>
      <button
        type="button"
        aria-label={ariaLabel ? `${ariaLabel}: ${date ? fmtFull(date) : 'ingen dato'}` : undefined}
        className={cn(
          'flex h-9 w-full items-center gap-2 rounded-lg border border-border bg-surface px-3 text-left text-sm text-fg outline-none transition-colors hover:border-border-strong focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/15 data-[state=open]:border-accent data-[state=open]:ring-3 data-[state=open]:ring-accent/15 mobile:h-11 mobile:text-base',
          className,
        )}
      >
        <CalendarDays className="size-4 shrink-0 text-fg-subtle" />
        <span className={cn('min-w-0 flex-1 truncate tabular-nums first-letter:uppercase', !date && 'text-fg-subtle')}>{date ? fmtShort(date) : 'Vælg dato'}</span>
      </button>
    </CalendarPopover>
  );
}
