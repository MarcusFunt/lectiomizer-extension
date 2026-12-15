// The "hold" filter on Opgaver: a searchable popover instead of a long native
// select. Holds are grouped by class ("L3d", "L2d" …, newest first), named by
// subject ("Matematik" next to "MA"), and show how many assignments each has
// in the current tab and search.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Popover } from 'radix-ui';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { clearOfBars } from '@/lib/platform';
import { subjectName } from '@/features/schedule/lessons';
import { SubjectDot } from './parts';

interface Option {
  hold: string;
  name: string;
  code: string;
  count: number;
}

/** "L3d MA" → { prefix: "L3d", code: "MA" }; a single word has no class prefix. */
function split(hold: string) {
  const parts = hold.trim().split(/\s+/);
  return parts.length > 1 ? { prefix: parts[0], code: parts.slice(1).join(' ') } : { prefix: '', code: hold };
}

const norm = (s: string) => s.toLocaleLowerCase('da');

/** Holds by class, newest class first; within a class by subject name. */
function groupHolds(holds: string[], counts: Map<string, number>, query: string) {
  const q = norm(query.trim());
  const groups = new Map<string, Option[]>();
  for (const hold of holds) {
    const { prefix, code } = split(hold);
    const name = subjectName(hold);
    if (q && !norm(`${hold} ${name}`).includes(q)) continue;
    const list = groups.get(prefix) ?? [];
    list.push({ hold, name, code, count: counts.get(hold) ?? 0 });
    groups.set(prefix, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (!a ? 1 : !b ? -1 : b.localeCompare(a, 'da', { numeric: true })))
    .map(([prefix, options]) => ({ prefix, options: options.sort((a, b) => a.name.localeCompare(b.name, 'da')) }));
}

export function HoldPicker({
  holds,
  counts,
  total,
  value,
  onChange,
}: {
  holds: string[];
  /** Assignments per hold in the current tab and search. */
  counts: Map<string, number>;
  total: number;
  value: string;
  onChange: (hold: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => groupHolds(holds, counts, query), [holds, counts, query]);
  // Flat order for the arrow keys: "Alle hold" (when not searching) and then every hold.
  const flat = useMemo(() => [...(query.trim() ? [] : ['']), ...groups.flatMap((g) => g.options.map((o) => o.hold))], [groups, query]);

  const scrollToActive = useCallback(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  useEffect(scrollToActive, [scrollToActive]);

  const openChange = (next: boolean) => {
    if (next) {
      // Start from the full list with the chosen hold highlighted.
      const all = ['', ...groupHolds(holds, counts, '').flatMap((g) => g.options.map((o) => o.hold))];
      setQuery('');
      setActive(Math.max(0, all.indexOf(value)));
    }
    setOpen(next);
  };

  const pick = (hold: string) => {
    onChange(hold);
    setOpen(false);
  };

  const keys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (flat.length ? (i + step + flat.length) % flat.length : 0));
    } else if (e.key === 'Enter' && flat[active] !== undefined) {
      e.preventDefault();
      pick(flat[active]);
    }
  };

  const selected = value ? { name: subjectName(value), hold: value } : null;
  let index = query.trim() ? 0 : 1;

  return (
    <Popover.Root open={open} onOpenChange={openChange}>
      <div className="relative">
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={`Vis hold: ${selected ? selected.hold : 'alle hold'}`}
            className={cn(
              'flex h-9 max-w-64 items-center gap-2 rounded-lg border border-border bg-surface pr-8 pl-3 text-sm text-fg outline-none transition-colors hover:border-border-strong focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/15 mobile:h-11 mobile:rounded-xl mobile:text-base',
              selected && 'border-accent/50 bg-accent-soft/50 pr-9',
              open && 'border-accent ring-3 ring-accent/15',
            )}
          >
            {selected ? (
              <>
                <SubjectDot hold={selected.hold} />
                <span className="truncate">{selected.name}</span>
                <span className="shrink-0 text-fg-subtle">{selected.hold}</span>
              </>
            ) : (
              <span>Alle hold</span>
            )}
          </button>
        </Popover.Trigger>
        {selected ? (
          <button
            type="button"
            aria-label="Vis alle hold"
            title="Vis alle hold"
            onClick={() => onChange('')}
            className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg mobile:size-8"
          >
            <X className="size-3.5" />
          </button>
        ) : (
          <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-fg-subtle" />
        )}
      </div>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={clearOfBars(12)}
          onOpenAutoFocus={(e) => {
            // The portal mounts after the initial active-index effect.
            scrollToActive();
            // Phones: no keyboard popping up just to tap a hold.
            if (matchMedia('(pointer: coarse)').matches) {
              e.preventDefault();
              (e.currentTarget as HTMLElement).focus();
            }
          }}
          className="z-50 flex max-h-[min(28rem,var(--radix-popover-content-available-height))] w-72 flex-col overflow-hidden rounded-xl border border-border bg-surface text-fg shadow-pop outline-none animate-pop mobile:w-80"
        >
          <label className="relative block shrink-0 border-b border-border">
            <span className="sr-only">Find hold</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={keys}
              placeholder="Find hold…"
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={flat.length ? `${listId}-${active}` : undefined}
              autoComplete="off"
              spellCheck={false}
              className="h-10 w-full bg-transparent pr-3 pl-9 text-sm outline-none placeholder:text-fg-subtle mobile:h-12 mobile:text-base"
            />
          </label>
          <div ref={list} id={listId} role="listbox" aria-label="Hold" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
            {!query.trim() && (
              <Row id={`${listId}-0`} index={0} active={active === 0} selected={!value} onPick={() => pick('')} onHover={setActive} count={total}>
                <span className="flex-1 truncate">Alle hold</span>
              </Row>
            )}
            {groups.map((g) => (
              <div key={g.prefix || '-'} role="group" aria-label={g.prefix || 'Andre'}>
                <div className="px-2.5 pt-2.5 pb-1 text-[11.5px] font-semibold tracking-wide text-fg-subtle mobile:text-[12.5px]">{g.prefix || 'Andre'}</div>
                {g.options.map((o) => {
                  const i = index++;
                  return (
                    <Row key={o.hold} id={`${listId}-${i}`} index={i} active={active === i} selected={value === o.hold} onPick={() => pick(o.hold)} onHover={setActive} count={o.count}>
                      <SubjectDot hold={o.hold} />
                      <span className="min-w-0 flex-1 truncate">
                        {o.name}
                        {norm(o.name) !== norm(o.code) && <span className="ml-1.5 text-fg-subtle">{o.code}</span>}
                      </span>
                    </Row>
                  );
                })}
              </div>
            ))}
            {!flat.length && <div className="px-3 py-6 text-center text-[13px] text-fg-subtle">Ingen hold matcher “{query.trim()}”</div>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Row({
  id,
  index,
  active,
  selected,
  count,
  onPick,
  onHover,
  children,
}: {
  id: string;
  index: number;
  active: boolean;
  selected: boolean;
  count: number;
  onPick: () => void;
  onHover: (index: number) => void;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      data-index={index}
      role="option"
      aria-selected={selected}
      onClick={onPick}
      onPointerMove={() => !active && onHover(index)}
      className={cn(
        'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13.5px] mobile:py-2.5 mobile:text-[15px]',
        active && 'bg-surface-2',
        selected && 'font-medium',
        count === 0 && !selected && 'text-fg-muted',
      )}
    >
      {children}
      <span className={cn('shrink-0 text-[12px] tabular-nums mobile:text-[13px]', count ? 'text-fg-subtle' : 'text-fg-subtle/60')}>{count}</span>
      <Check className={cn('size-3.5 shrink-0 text-accent', !selected && 'invisible')} />
    </div>
  );
}
