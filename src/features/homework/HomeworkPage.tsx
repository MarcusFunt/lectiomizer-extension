import { activeSubjectName } from '@/lib/subjects';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { BookOpen, ChevronRight, Clock, ExternalLink, Eye, EyeOff, ListChecks, MapPin, Plus, StickyNote, UserRound, X } from 'lucide-react';
import { Page, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ReadingSummaries } from '@/features/books/BookSummary';
import { BookText, RichText } from '@/components/RichText';
import { useLectioPage, useSchoolId, type Loaded } from '@/lib/lectio/query';
import { PATHS, pageUrl } from '@/lib/lectio/paths';
import { readHomework } from '@/lib/lectio/readers/homework.js';
import { readActivity } from '@/lib/lectio/readers/activity.js';
import { dayDiff, fmtLongDate, fmtTime } from '@/lib/format';
import { subjectColor } from '@/lib/subjects';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { SmartLink } from '@/features/home/SmartLink';
import { absidFromHref, activityPath, type ActivityData } from '@/features/lesson/lesson-utils';
import { detailSections } from '@/features/schedule/lessons';
import { People } from '@/features/people/PersonPopover';
import { Rooms } from '@/features/rooms/RoomPopover';
import { groupByDay, type HomeworkData, type HomeworkRow } from './model';
import { homeworkKey, mergeTodos, type PlanDay, type Todo } from './todo-model';
import { useHideDone, useHomeworkTicks, useTodos } from './store';
import { CheckButton, TodoForm } from './parts';
import { StudienetRelated } from '@/features/studienet/StudienetRelated';

const read = readHomework as (doc: Document) => HomeworkData;

type Ticks = ReturnType<typeof useHomeworkTicks>;
type Todos = ReturnType<typeof useTodos>;

export default function HomeworkPage() {
  const school = useSchoolId();
  const { data: loaded, isPending, error, refetch } = useLectioPage(PATHS.homework, read);
  const lectioUrl = pageUrl(school, PATHS.homework);
  const rows = loaded?.data.rows;
  const ticks = useHomeworkTicks();
  const todos = useTodos();
  const [hideDone, setHideDone] = useHideDone();
  const [adding, setAdding] = useState(false);
  const plan = useMemo(() => mergeTodos(groupByDay(rows ?? []), todos.todos), [rows, todos.todos]);
  const now = new Date();

  const rowDone = (row: HomeworkRow) => ticks.isDone(homeworkKey(row.lesson.href, row.start));
  const doneCount = plan.reduce((n, d) => n + d.rows.filter(rowDone).length + d.todos.filter((t) => t.done).length, 0);
  const shown = hideDone
    ? plan.map((d) => ({ ...d, rows: d.rows.filter((r) => !rowDone(r)), todos: d.todos.filter((t) => !t.done) })).filter((d) => d.rows.length || d.todos.length)
    : plan;
  const open = rows ? rows.filter((r) => !rowDone(r)).length : 0;

  return (
    <Page>
      <PageHeader
        title="Lektier"
        description={
          rows
            ? !rows.length
              ? 'Ingen lektier lige nu'
              : open === rows.length
                ? `${rows.length} ${rows.length === 1 ? 'modul' : 'moduler'} med lektier forude`
                : `${open} af ${rows.length} moduler med lektier mangler`
            : 'Lektier til de kommende moduler'
        }
        actions={
          <>
            {doneCount > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setHideDone(!hideDone)} aria-pressed={hideDone}>
                {hideDone ? <Eye /> : <EyeOff />} {hideDone ? `Vis færdige (${doneCount})` : 'Skjul færdige'}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setAdding(true)} disabled={!todos.ready}>
              <Plus /> Ny to-do
            </Button>
            <Button variant="ghost" size={isMobile ? 'icon' : 'sm'} asChild aria-label="Åbn i Lectio">
              <a href={lectioUrl} target="_blank" rel="noreferrer">
                <ExternalLink /> {!isMobile && 'Åbn i Lectio'}
              </a>
            </Button>
          </>
        }
      />
      {adding && (
        <Card className="mb-6 p-3">
          <TodoForm onAdd={todos.add} onClose={() => setAdding(false)} />
        </Card>
      )}
      {isPending ? (
        <ListSkeleton />
      ) : error ? (
        <Card>
          <ErrorState error={error} onRetry={() => refetch()} href={lectioUrl} />
        </Card>
      ) : shown.length ? (
        <div className={cn('content-reveal', isMobile ? 'space-y-5' : 'space-y-7')}>
          {shown.map((day) => (
            <DaySection key={day.key || 'undated'} day={day} now={now} ticks={ticks} todos={todos} />
          ))}
        </div>
      ) : plan.length ? (
        <Card>
          <EmptyState icon={<ListChecks />} title="Alt er klaret" description="Alle lektier og to-dos er markeret som færdige." action={<Button size="sm" onClick={() => setHideDone(false)}><Eye /> Vis færdige</Button>} />
        </Card>
      ) : (
        <Card>
          <EmptyState icon={<BookOpen />} title="Ingen lektier" description="Når en lærer lægger lektier på et kommende modul, dukker de op her. Du kan også selv tilføje en to-do." />
        </Card>
      )}
    </Page>
  );
}

const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase('da') + s.slice(1);

function DaySection({ day, now, ticks, todos }: { day: PlanDay; now: Date; ticks: Ticks; todos: Todos }) {
  const diff = day.date ? dayDiff(day.date, now) : null;
  const when = diff === null ? '' : diff === 0 ? 'I dag' : diff === 1 ? 'I morgen' : diff > 1 ? `Om ${diff} dage` : diff < 0 ? 'Overskredet' : '';
  return (
    <section className="animate-in">
      <h2 className="mb-2 flex items-baseline gap-2 px-1 text-[13px] font-semibold text-fg">
        {day.date ? capitalize(fmtLongDate(day.date)) : 'Uden dato'}
        {when && <span className={cn('font-normal', diff! <= 1 ? 'text-warning-soft-fg' : 'text-fg-subtle')}>{when}</span>}
      </h2>
      <div className={isMobile ? 'space-y-2' : 'space-y-3'}>
        {day.rows.map((row, i) => {
          const key = homeworkKey(row.lesson.href, row.start);
          return <LessonCard key={(row.lesson.href || '') + i} row={row} done={ticks.isDone(key)} onToggle={key ? () => ticks.toggle(key, row.start) : undefined} />;
        })}
        {day.todos.length > 0 && (
          <Card>
            <ul className="divide-y divide-border">
              {day.todos.map((t) => (
                <TodoRow key={t.id} todo={t} todos={todos} />
              ))}
            </ul>
          </Card>
        )}
      </div>
    </section>
  );
}

function TodoRow({ todo, todos }: { todo: Todo; todos: Todos }) {
  return (
    <li className="group flex items-center gap-3 py-2.5 pr-2 pl-4 sm:pl-5 mobile:min-h-12 mobile:py-1">
      <CheckButton checked={todo.done} onChange={() => todos.toggle(todo.id)} label={todo.text} />
      <span className={cn('min-w-0 flex-1 text-[14px] break-words mobile:text-[15px]', todo.done ? 'text-fg-subtle line-through' : 'text-fg')}>{todo.text}</span>
      <Button variant="ghost" size="icon-sm" aria-label={`Slet ${todo.text}`} onClick={() => todos.remove(todo.id)} className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 mobile:opacity-100">
        <X />
      </Button>
    </li>
  );
}

/** Keep book links when collapsing the lesson into a two-line phone preview. */
function previewText(node: Element): ReactNode {
  return Array.from(node.childNodes, (child, i) => {
    if (child.nodeType === 3) return <BookText key={i} text={child.textContent || ''} />;
    if (child.nodeType !== 1) return null;
    const el = child as Element;
    if (el.matches('script, style')) return null;
    if (el.matches('a')) return <BookText key={i} text={el.textContent || ''} href={(el as HTMLAnchorElement).href} />;
    const space = el.matches('p, div, li, h1, h2, h3, h4, h5, h6, br, td, th, tr, blockquote');
    return <Fragment key={i}>{previewText(el)}{space && ' '}</Fragment>;
  });
}

function useHomeworkPreview(row: HomeworkRow, absid: string | null, load: boolean) {
  const query = useLectioPage(load && absid ? activityPath(absid) : null, readActivity);
  const activity = (query.data as Loaded<ActivityData> | undefined)?.data;
  const blocks = activity?.sections.filter((s) => /lekti/i.test(s.title)).flatMap((s) => s.items) ?? [];
  const plain = (text: string | null | undefined) => (text || '').replace(/\s+/g, ' ').trim();
  const text = blocks.length
    ? blocks.map((b) => <Fragment key={b.id}>{previewText(b.node)} </Fragment>)
    : row.items.map((item, i) => <Fragment key={i}>{i > 0 && ' · '}<BookText text={item.title} href={item.href} /></Fragment>);
  const note = plain(activity?.note || row.note || detailSections(row.details).note);
  return { text: text.length ? text : null, note };
}

/**
 * The phone's Lektier: the module and a couple of lines of what is for it.
 * The title's link covers the card, with the book links on top of it.
 */
function CompactLessonCard({ row, done, onToggle }: { row: HomeworkRow; done: boolean; onToggle?: () => void }) {
  const { lesson, start, end } = row;
  const color = subjectColor(lesson.holds[0] || lesson.title || '');
  const title = lesson.title || lesson.holds.map((h) => activeSubjectName(h) || h).join(', ') || 'Modul';
  const hold = lesson.holds.length === 1 && lesson.holds[0] !== title ? lesson.holds[0] : '';
  const cancelled = lesson.status === 'cancelled';
  const preview = useHomeworkPreview(row, absidFromHref(lesson.href), !done);
  const meta = [start && end ? `${fmtTime(start)}–${fmtTime(end)}` : '', lesson.room].filter(Boolean).join(' · ');
  return (
    <Card className={cn('relative overflow-hidden transition-opacity', done && 'opacity-60')}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: color.bar }} />
      <div className="flex items-start gap-3 py-3 pr-2 pl-4">
        {onToggle && <CheckButton checked={done} onChange={onToggle} label={`Lektier til ${title}`} className="mt-0.5" />}
        <div className="relative flex min-w-0 flex-1 items-start gap-2 active:opacity-70">
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <SmartLink href={lesson.href} className={cn('min-w-0 truncate text-[15px] font-semibold tracking-[-0.01em] text-fg after:absolute after:inset-0', (cancelled || done) && 'line-through')}>{title}</SmartLink>
              {cancelled && <Badge tone="danger">Aflyst</Badge>}
              {lesson.status === 'changed' && <Badge tone="warning">Ændret</Badge>}
            </span>
            {(hold || meta) && <span className="mt-0.5 block truncate text-[12.5px] text-fg-muted tabular-nums">{[hold, meta].filter(Boolean).join(' · ')}</span>}
            {!done && preview.text && <span className="mt-1.5 line-clamp-2 text-[13.5px] leading-snug text-fg [&_a]:relative">{preview.text}</span>}
            {!done && preview.note && (
              <span className="mt-1.5 flex gap-1.5 text-[13px] text-fg-muted">
                <StickyNote className="mt-0.5 size-3.5 shrink-0 text-warning-soft-fg" />
                <span className="line-clamp-1 [&_a]:relative"><BookText text={preview.note} /></span>
              </span>
            )}
          </span>
          <ChevronRight className="size-4 shrink-0 self-center text-fg-subtle" />
        </div>
      </div>
    </Card>
  );
}

function LessonCard({ row, done, onToggle }: { row: HomeworkRow; done: boolean; onToggle?: () => void }) {
  if (isMobile) return <CompactLessonCard row={row} done={done} onToggle={onToggle} />;
  return <FullLessonCard row={row} done={done} onToggle={onToggle} />;
}

function FullLessonCard({ row, done, onToggle }: { row: HomeworkRow; done: boolean; onToggle?: () => void }) {
  const { lesson, start, end } = row;
  const absid = absidFromHref(lesson.href);
  const color = subjectColor(lesson.holds[0] || lesson.title || '');
  const title = lesson.title || lesson.holds.map((h) => activeSubjectName(h) || h).join(', ') || 'Modul';
  // Fællesarrangementer list every class; the title says enough there.
  const holds = lesson.holds.length <= 2 ? lesson.holds : [];
  const time = start && end ? `${fmtTime(start)}–${fmtTime(end)}` : '';
  const cancelled = lesson.status === 'cancelled';

  return (
    <Card className={cn('relative overflow-hidden transition-opacity', done && 'opacity-60')}>
      <div aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: color.bar }} />
      <div className={cn('flex items-start gap-3 pt-4 pr-3 pl-6 sm:pr-4 sm:pl-7', done && 'pb-4')}>
        {onToggle && <CheckButton checked={done} onChange={onToggle} label={`Lektier til ${title}`} className="mt-[1px]" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {holds.map((h) => (
              <span key={h} className="inline-flex h-5 items-center rounded-full px-2 text-[11.5px] font-semibold text-fg" style={{ background: `color-mix(in oklch, ${color.bar} 20%, transparent)` }}>{h}</span>
            ))}
            <h3 className={cn('min-w-0 text-[15px] font-semibold tracking-[-0.01em] text-fg', (cancelled || done) && 'line-through', cancelled && 'decoration-danger/60')}>
              <SmartLink href={lesson.href} className="hover:text-accent-soft-fg">{title}</SmartLink>
            </h3>
            {cancelled && <Badge tone="danger">Aflyst</Badge>}
            {lesson.status === 'changed' && <Badge tone="warning">Ændret</Badge>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-fg-muted">
            {(time || lesson.module) && (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="size-3.5 text-fg-subtle" /> {[time, lesson.module].filter(Boolean).join(' · ')}
              </span>
            )}
            {lesson.room && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3.5 text-fg-subtle" /> <Rooms rooms={lesson.room} day={start} />
              </span>
            )}
            {lesson.teachers.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <UserRound className="size-3.5 text-fg-subtle" /> <People names={lesson.teachers} kind="laerer" />
              </span>
            )}
          </div>
        </div>
        <Button variant="ghost" size="sm" asChild className="shrink-0 text-fg-muted">
          <SmartLink href={lesson.href}>
            <span className="hidden sm:inline">Åbn modul</span> <ChevronRight />
          </SmartLink>
        </Button>
      </div>
      {!done && <HomeworkBody row={row} absid={absid} />}
    </Card>
  );
}

/** The overview only has each item's heading; the full text comes from the lesson's own page. */
function HomeworkBody({ row, absid }: { row: HomeworkRow; absid: string | null }) {
  const query = useLectioPage(absid ? activityPath(absid) : null, readActivity);
  const activity = (query.data as Loaded<ActivityData> | undefined)?.data;
  const blocks = activity?.sections.filter((s) => /lekti/i.test(s.title)).flatMap((s) => s.items) ?? [];
  const note = activity?.note || row.note || detailSections(row.details).note;

  return (
    <div className="pt-2 pr-4 pb-4 pl-6 sm:pr-5 sm:pl-7">
      {blocks.length ? (
        <div className="divide-y divide-border">
          {blocks.map((item) => (
            <article key={item.id} className="py-2 first:pt-0 last:pb-0 [&_.prose-lectio>*:first-child]:mt-0 [&_.prose-lectio>*:last-child]:mb-0 [&_.prose-lectio>h1:first-child]:text-[15px]">
              <RichText node={item.node} />
            </article>
          ))}
        </div>
      ) : row.items.length ? (
        <ul className="space-y-1.5" aria-busy={query.isFetching}>
          {row.items.map((item, i) => (
            <li key={item.href + i} className="flex gap-2 text-[14.5px] text-fg">
              <BookOpen className="mt-[3px] size-4 shrink-0 text-accent" /> <span className="min-w-0 break-words"><BookText text={item.title} href={item.href} /></span>
            </li>
          ))}
        </ul>
      ) : null}
      {note && (
        <aside className={cn('flex gap-2.5 rounded-lg bg-warning-soft/60 px-3 py-2', (blocks.length > 0 || row.items.length > 0) && 'mt-3')}>
          <StickyNote className="mt-0.5 size-4 shrink-0 text-warning-soft-fg" />
          <p className="min-w-0 text-[13.5px] whitespace-pre-line text-fg"><BookText text={note} /></p>
        </aside>
      )}
      <ReadingSummaries sources={[...(blocks.length ? blocks.map(item => item.node) : row.items.flatMap(item => [item.href, item.title])), note]} />
      <StudienetRelated variant="inline" topics={[row.lesson.title, ...(activity?.phases.map((p) => p.label) ?? [])]} subjects={row.lesson.holds} className="mt-3" />
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Indlæser lektier">
      <Skeleton className="h-4 w-44" />
      {Array.from({ length: 3 }, (_, i) => (
        <Card key={i} className="space-y-3 py-4 pr-5 pl-7">
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3.5 w-3/5" />
        </Card>
      ))}
    </div>
  );
}
