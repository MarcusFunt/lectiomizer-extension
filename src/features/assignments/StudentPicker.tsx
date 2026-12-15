// "Tilføj til gruppen": a searchable popover like the hold filter on Opgaver
// (HoldPicker) instead of Lectio's long native select. Classmates are grouped
// by class ("L3d", "L3h" …), shown with their photo, and picking one adds them.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Popover } from 'radix-ui';
import { LoaderCircle, Search, UserPlus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { clearOfBars } from '@/lib/platform';
import { Avatar } from '@/components/ui/avatar';
import { useQuery } from '@tanstack/react-query';
import { useSchoolId } from '@/lib/lectio/query';
import { cardPhoto, photoKey, usePhotoIndex, useSeen } from '@/features/people/photos';

/**
 * A student's photo, or their initials. `id` is Lectio's student id, with or
 * without the context card's "S". Uses the school's photo list only if it is
 * already loaded (fetching it means one request per class); otherwise the
 * student's own context card, once on screen. Both are kept for a week.
 */
export function StudentAvatar({ id, name, size }: { id: string; name: string; size: number }) {
  const [ref, seen] = useSeen<HTMLSpanElement>();
  const school = useSchoolId();
  const student = id.replace(/^S/, '');
  const fromIndex = usePhotoIndex(false).data?.get(photoKey('elev', student));
  const cardId = `S${student}`;
  const card = useQuery({
    enabled: seen && !!student && !fromIndex,
    queryKey: ['lectio-photo', school, cardId],
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: () => cardPhoto(school, cardId),
  });
  const photo = fromIndex ?? card.data;
  return (
    <span ref={ref} className="inline-flex shrink-0">
      <Avatar name={name} src={photo} size={size} zoom={false} />
    </span>
  );
}

interface Student {
  value: string;
  name: string;
  /** "L3d" from "(L3d 20)". */
  cls: string;
  /** "L3d 20". */
  full: string;
}

/** "Anna Andersen (L3d 20)" → name, class and the whole bracket. */
function parse(value: string, label: string): Student {
  const m = label.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  const name = (m ? m[1] : label).trim();
  const full = (m?.[2] ?? '').trim();
  return { value, name, full, cls: full.split(/\s+/)[0] ?? '' };
}

const norm = (s: string) => s.toLocaleLowerCase('da');

function groupStudents(students: Student[], query: string) {
  const q = norm(query.trim());
  const groups = new Map<string, Student[]>();
  for (const s of students) {
    if (q && !norm(`${s.name} ${s.full}`).includes(q)) continue;
    const list = groups.get(s.cls) ?? [];
    list.push(s);
    groups.set(s.cls, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (!a ? 1 : !b ? -1 : a.localeCompare(b, 'da', { numeric: true })))
    .map(([cls, list]) => ({ cls, list: list.sort((a, b) => a.name.localeCompare(b.name, 'da')) }));
}

export function StudentPicker({
  options,
  disabled,
  adding,
  onPick,
}: {
  options: Array<{ value: string; label: string }>;
  disabled: boolean;
  adding: boolean;
  onPick: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);

  const students = useMemo(() => options.map((o) => parse(o.value, o.label)), [options]);
  const groups = useMemo(() => groupStudents(students, query), [students, query]);
  const flat = useMemo(() => groups.flatMap((g) => g.list), [groups]);
  // One class only: the class heading says nothing.
  const headings = groups.length > 1;

  const scrollToActive = useCallback(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  useEffect(scrollToActive, [scrollToActive]);

  const openChange = (next: boolean) => {
    if (next) {
      setQuery('');
      setActive(0);
    }
    setOpen(next);
  };

  const pick = (value: string) => {
    // The list stays mounted while it animates out: a second Enter or click must not add twice.
    if (!open || disabled) return;
    onPick(value);
    setOpen(false);
  };

  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (flat.length ? (i + step + flat.length) % flat.length : 0));
    } else if (e.key === 'Enter' && flat[active]) {
      e.preventDefault();
      pick(flat[active].value);
    }
  };

  let index = 0;

  return (
    <Popover.Root open={open} onOpenChange={openChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            'flex h-9 w-full items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-fg-muted outline-none transition-colors hover:border-border-strong hover:text-fg focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/15 disabled:opacity-60 mobile:h-11 mobile:rounded-xl mobile:text-base',
            open && 'border-accent text-fg ring-3 ring-accent/15',
          )}
        >
          {adding ? <LoaderCircle className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
          <span className="truncate">Tilføj elev…</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={clearOfBars(12)}
          onOpenAutoFocus={(e) => {
            scrollToActive();
            // Phones: no keyboard popping up just to tap a name.
            if (matchMedia('(pointer: coarse)').matches) {
              e.preventDefault();
              (e.currentTarget as HTMLElement).focus();
            }
          }}
          className="z-50 flex max-h-[min(28rem,var(--radix-popover-content-available-height))] w-[max(var(--radix-popover-trigger-width),18rem)] flex-col overflow-hidden rounded-xl border border-border bg-surface text-fg shadow-pop outline-none animate-pop mobile:w-80"
        >
          <label className="relative block shrink-0 border-b border-border">
            <span className="sr-only">Find elev</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={keys}
              placeholder="Find elev…"
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={flat.length ? `${listId}-${active}` : undefined}
              autoComplete="off"
              spellCheck={false}
              className="h-10 w-full bg-transparent pr-3 pl-9 text-sm outline-none placeholder:text-fg-subtle mobile:h-12 mobile:text-base"
            />
          </label>
          <div ref={list} id={listId} role="listbox" aria-label="Elever" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
            {groups.map((g) => (
              <div key={g.cls || '-'} role="group" aria-label={g.cls || 'Andre'}>
                {headings && <div className="px-2.5 pt-2.5 pb-1 text-[11.5px] font-semibold tracking-wide text-fg-subtle mobile:text-[12.5px]">{g.cls || 'Andre'}</div>}
                {g.list.map((s) => {
                  const i = index++;
                  return (
                    <div
                      key={s.value}
                      id={`${listId}-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={false}
                      onClick={() => pick(s.value)}
                      onPointerMove={() => active !== i && setActive(i)}
                      className={cn('flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-[13.5px] mobile:py-2 mobile:text-[15px]', active === i && 'bg-surface-2')}
                    >
                      <StudentAvatar id={s.value} name={s.name} size={24} />
                      <span className="min-w-0 flex-1 truncate">{s.name}</span>
                      <span className="shrink-0 text-[12px] tabular-nums text-fg-subtle mobile:text-[13px]">{s.full}</span>
                    </div>
                  );
                })}
              </div>
            ))}
            {!flat.length && <div className="px-3 py-6 text-center text-[13px] text-fg-subtle">Ingen elever matcher “{query.trim()}”</div>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
