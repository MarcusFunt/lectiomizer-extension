// The results of a Spørgeskema (spoergeskemarapportering.aspx): the response
// rate, every question's distribution and the written answers. Clicking an
// answer filters the rest of the results to the respondents who gave it, and
// everything shown can be exported (PDF, HTML, CSV, Markdown, JSON).
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { DropdownMenu } from 'radix-ui';
import {
  ArrowLeft, Braces, ChevronDown, Download, ExternalLink, EyeOff, FileCode2, FileSpreadsheet, FileText, Filter, ListChecks, Printer, Search, Sheet, X,
} from 'lucide-react';
import { Page } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { RichText } from '@/components/RichText';
import { useLectioPage, useSchoolId } from '@/lib/lectio/query';
import { pageUrl, questionnaireResultsPath } from '@/lib/lectio/paths';
import { readQuestionnaireResults } from '@/lib/lectio/readers/questionnaire.js';
import { useBack } from '@/lib/nav';
import { cn } from '@/lib/cn';
import { clearOfBars, isMobile } from '@/lib/platform';
import { downloadText } from '@/features/schedule/ics';
import {
  NO_FILTER, describeFilter, groupsOf, isFiltered, matchingKeys, openState, respondentsOf, responseRate, responsesFor, tally, textAnswers, toggleChoice,
  type QuestionnaireResults, type ResultFilter, type ResultQuestion,
} from './results';
import { FORMATS, exportName, render, toHtml, type ExportFormat } from './results-export';

const read = readQuestionnaireResults as (doc: Document) => QuestionnaireResults;

export default function QuestionnaireResultsPage() {
  const { id = '' } = useParams();
  const school = useSchoolId();
  const url = pageUrl(school, questionnaireResultsPath(id));
  const query = useLectioPage(questionnaireResultsPath(id), read);
  const back = useBack('/questionnaires');

  return (
    <Page className="max-w-[880px]">
      <Button variant="ghost" size="sm" asChild className="-ml-2.5 mb-3 text-fg-muted mobile:hidden">
        <Link to="/questionnaires" onClick={back}><ArrowLeft /> Spørgeskemaer</Link>
      </Button>
      {query.isPending ? (
        <ResultsSkeleton />
      ) : query.error ? (
        <Card><ErrorState error={query.error} onRetry={() => query.refetch()} href={url} /></Card>
      ) : (
        <Results key={id} results={query.data!.data} url={url} />
      )}
    </Page>
  );
}

function Results({ results, url }: { results: QuestionnaireResults; url: string }) {
  const [filter, setFilter] = useState<ResultFilter>(NO_FILTER);
  const [search, setSearch] = useState('');
  const respondents = useMemo(() => respondentsOf(results), [results]);
  const groups = useMemo(() => groupsOf(respondents), [respondents]);
  const keys = useMemo(() => matchingKeys(results, filter), [results, filter]);
  const filtered = isFiltered(filter);
  const shown = keys ? keys.size : respondents.length;
  const rate = responseRate(results);
  const answering = openState(results.answering);
  const answerable = results.questions.filter((q) => q.kind !== 'info');
  const canFilter = results.questions.some((q) => q.kind === 'choice' && q.responses.length > 0);
  const hasText = results.questions.some((q) => q.kind === 'text');

  const choose = (q: ResultQuestion, option: string) => setFilter((f) => toggleChoice(f, q.key, option));
  const selected = (q: ResultQuestion) => new Set(filter.choices.filter((c) => c.question === q.key).map((c) => c.option));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-fg-muted">
            {results.owner && <span>{results.owner}</span>}
            {results.anonymous && (
              <span className="inline-flex items-center gap-1"><span aria-hidden className="text-fg-subtle">·</span><EyeOff className="size-3" /> Anonym</span>
            )}
            {answering.open !== null && (
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden className="text-fg-subtle">·</span>
                <span className={cn('size-1.5 rounded-full', answering.open ? 'bg-success' : 'bg-fg-subtle')} />
                {answering.open ? 'Åben for besvarelse' : 'Lukket for besvarelse'}
                {answering.period && <span className="tabular-nums text-fg-subtle">{answering.period}</span>}
              </span>
            )}
          </div>
          <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.025em] text-fg">{results.title || 'Spørgeskema'}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportMenu results={results} filter={filter} />
          <Button variant="ghost" size="sm" asChild>
            <a href={url} target="_blank" rel="noreferrer"><ExternalLink /> Lectio</a>
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {rate && (
          <Stat label="Svarprocent" value={`${rate.percent.toLocaleString('da-DK')} %`}>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, rate.percent)}%` }} />
            </div>
          </Stat>
        )}
        {rate && <Stat label="Har svaret" value={rate.submitted.toLocaleString('da-DK')} sub={`af ${rate.enrolled.toLocaleString('da-DK')} modtagere`} />}
        <Stat label="Spørgsmål" value={String(answerable.length)} sub={breakdown(results)} className="col-span-2 sm:col-span-1" />
      </div>

      {(canFilter || hasText || groups.length > 1) && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {hasText && (
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Søg i skriftlige svar…" className="pl-9" aria-label="Søg i skriftlige svar" />
              </div>
            )}
            {groups.length > 1 && (
              <Select
                value={filter.group ?? ''}
                onChange={(e) => setFilter((f) => ({ ...f, group: e.target.value || null }))}
                aria-label="Vis kun en gruppe"
                className="w-full sm:w-[220px]"
              >
                <option value="">Alle grupper ({respondents.length})</option>
                {groups.map((g) => (
                  <option key={g.group} value={g.group}>{g.group} ({g.count})</option>
                ))}
              </Select>
            )}
          </div>
          {filtered ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft/50 px-3 py-2 text-[13px] text-fg">
              <Filter className="size-4 text-accent-soft-fg" />
              <span className="min-w-0 flex-1">
                Viser <b className="tabular-nums">{shown}</b> af {respondents.length} respondenter: {describeFilter(results, filter)}
              </span>
              <Button variant="ghost" size="sm" onClick={() => setFilter(NO_FILTER)}><X /> Ryd filter</Button>
            </div>
          ) : canFilter ? (
            <p className="px-1 text-[12.5px] text-fg-subtle">Tip: {isMobile ? 'Tryk' : 'Klik'} på et svar for kun at se resultaterne fra dem, der valgte det.</p>
          ) : null}
        </div>
      )}

      <div className="space-y-3">
        {results.questions.map((q) => (
          <QuestionResult key={q.key} q={q} keys={keys} selected={selected(q)} onChoose={canFilter ? (o) => choose(q, o) : undefined} search={search} />
        ))}
        {!results.questions.length && (
          <Card><EmptyState icon={<ListChecks />} title="Ingen resultater endnu" description="Lectio viser ingen spørgsmål med svar for dette spørgeskema." /></Card>
        )}
      </div>
    </div>
  );
}

/** "117 elever · 0 lærere" from Lectio's counts, the groups that answered. */
function breakdown(results: QuestionnaireResults) {
  const groups = results.stats?.groups.filter((g) => g.submitted > 0) ?? [];
  if (groups.length < 2) return undefined;
  return groups.map((g) => `${g.submitted} ${g.label.replace(/^antal\s+/i, '')}`).join(' · ');
}

function Stat({ label, value, sub, children, className }: { label: string; value: string; sub?: string; children?: React.ReactNode; className?: string }) {
  return (
    <Card className={cn('px-4 py-3', className)}>
      <div className="text-[12px] font-medium text-fg-muted">{label}</div>
      <div className="mt-0.5 text-[22px] font-semibold tracking-[-0.02em] tabular-nums text-fg">{value}</div>
      {sub && <div className="truncate text-[12px] text-fg-subtle">{sub}</div>}
      {children}
    </Card>
  );
}

function QuestionResult({ q, keys, selected, onChoose, search }: { q: ResultQuestion; keys: Set<string> | null; selected: Set<string>; onChoose?: (option: string) => void; search: string }) {
  if (q.kind === 'info') {
    return (
      <section className={cn('px-1', q.level === 1 ? 'pt-4 first:pt-0' : 'pt-1')}>
        <h2 className={cn('font-semibold tracking-[-0.015em] text-fg', q.level === 1 ? 'text-[17px]' : 'text-[15px]')}>
          {q.number && <span className="mr-2 tabular-nums text-fg-subtle">{q.number}</span>}
          {q.title}
        </h2>
        {q.text && <RichText node={q.text} className="mt-1.5 text-[14px] text-fg-muted" />}
      </section>
    );
  }
  return (
    <Card className="px-5 py-4">
      <div className="flex items-start gap-3">
        {q.number && (
          <span className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-surface-3 px-1.5 text-[11px] font-semibold tabular-nums text-fg-muted">{q.number}</span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-[14.5px] font-medium text-fg">{q.title || 'Spørgsmål'}</h3>
          {q.text && <RichText node={q.text} className="mt-1 text-[13.5px] text-fg-muted" />}
          <div className="mt-3">
            {q.kind === 'choice' ? <ChoiceResult q={q} keys={keys} selected={selected} onChoose={onChoose} /> : <TextResult q={q} keys={keys} search={search} />}
          </div>
        </div>
      </div>
    </Card>
  );
}

function ChoiceResult({ q, keys, selected, onChoose }: { q: ResultQuestion; keys: Set<string> | null; selected: Set<string>; onChoose?: (option: string) => void }) {
  const [open, setOpen] = useState(false);
  const t = tally(q, keys);
  const top = Math.max(...t.options.map((o) => o.count));
  const responses = responsesFor(q, keys);
  return (
    <div>
      <p className="mb-2 text-[12px] text-fg-subtle">
        {q.multiple ? 'Flere svar mulige' : 'Ét svar'} · {t.total} {t.total === 1 ? 'respondent' : 'respondenter'}
      </p>
      <ul className="space-y-1">
        {t.options.map((o) => {
          const on = selected.has(o.label);
          const content = (
            <>
              <span className="min-w-0 flex-1 text-left">
                <span className="flex items-baseline justify-between gap-3">
                  <span className={cn('min-w-0 break-words text-[13.5px]', on ? 'font-medium text-fg' : 'text-fg')}>{o.label || '–'}</span>
                  <span className="shrink-0 text-[13px] tabular-nums text-fg">
                    {o.count} <span className="inline-block w-14 text-right text-fg-muted">{o.percent.toLocaleString('da-DK')} %</span>
                  </span>
                </span>
                <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-3">
                  <span
                    className={cn('progress-fill block h-full w-full rounded-full', on || (o.count === top && top > 0) ? 'bg-accent' : 'bg-accent/45')}
                    style={{ transform: `scaleX(${Math.max(0, Math.min(1, o.percent / 100))})` }}
                  />
                </span>
              </span>
            </>
          );
          return (
            <li key={o.label}>
              {onChoose ? (
                <button
                  type="button"
                  onClick={() => onChoose(o.label)}
                  aria-pressed={on}
                  title={on ? 'Fjern fra filter' : 'Vis kun dem, der svarede dette'}
                  className={cn('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 -mx-2 transition-colors hover:bg-surface-2', on && 'bg-accent-soft/60 ring-1 ring-accent/40 hover:bg-accent-soft/80')}
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-center gap-2 py-1.5">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      {!!t.unanswered?.count && (
        <p className="mt-1.5 text-[12.5px] text-fg-subtle tabular-nums">Ubesvaret: {t.unanswered.count} ({t.unanswered.percent.toLocaleString('da-DK')} %)</p>
      )}
      {responses.length > 0 && (
        <>
          <button type="button" onClick={() => setOpen((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-fg-muted hover:text-fg" aria-expanded={open}>
            <ChevronDown className={cn('size-3.5 transition-transform', !open && '-rotate-90')} />
            {open ? 'Skjul enkeltsvar' : `Vis enkeltsvar (${responses.length})`}
          </button>
          {open && <ResponseList responses={responses.map((r) => ({ who: r.respondent, answer: r.choices.join(', ') || r.answer }))} />}
        </>
      )}
    </div>
  );
}

const fold = (s: string) => s.toLocaleLowerCase('da').normalize('NFKD').replace(/[̀-ͯ]/g, '');

function TextResult({ q, keys, search }: { q: ResultQuestion; keys: Set<string> | null; search: string }) {
  const [all, setAll] = useState(false);
  const answers = textAnswers(q, keys);
  const needle = fold(search.trim());
  const hits = needle ? answers.filter((a) => fold(a.answer).includes(needle) || fold(a.respondent.name).includes(needle)) : answers;
  const LIMIT = 6;
  const visible = all || needle ? hits : hits.slice(0, LIMIT);
  return (
    <div>
      <p className="mb-2 text-[12px] text-fg-subtle">
        {needle ? `${hits.length} af ${answers.length} skriftlige svar matcher` : `${answers.length} skriftlige svar`}
      </p>
      {visible.length ? (
        <ul className="space-y-1.5">
          {visible.map((a) => (
            <li key={a.respondent.key} className="rounded-lg border-l-2 border-border-strong bg-surface-2 px-3 py-2 text-[13.5px] whitespace-pre-wrap break-words text-fg">
              {!a.respondent.anonymous && (
                <span className="mb-0.5 block text-[12px] font-medium text-fg-muted">
                  {a.respondent.name}
                </span>
              )}
              <LongText text={a.answer} needle={needle} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-fg-muted">{needle ? 'Ingen svar matcher søgningen.' : 'Ingen har skrevet noget her.'}</p>
      )}
      {!needle && hits.length > LIMIT && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-fg-muted hover:text-fg" aria-expanded={all}>
          <ChevronDown className={cn('size-3.5 transition-transform', !all && '-rotate-90')} />
          {all ? 'Vis færre' : `Vis alle ${hits.length} svar`}
        </button>
      )}
    </div>
  );
}

/** Very long answers are cut short until asked for; a search shows them whole. */
function LongText({ text, needle }: { text: string; needle: string }) {
  const [open, setOpen] = useState(false);
  const LONG = 600;
  if (needle || open || text.length <= LONG) return <Highlight text={text} needle={needle} />;
  return (
    <>
      {text.slice(0, LONG).replace(/\s+\S*$/, '')}…{' '}
      <button type="button" onClick={() => setOpen(true)} className="font-medium text-fg-muted underline-offset-2 hover:text-fg hover:underline">
        Vis hele ({Math.round(text.length / 100) / 10}k tegn)
      </button>
    </>
  );
}

/** Marks the search term in an answer (accent- and case-insensitive, same length after folding). */
function Highlight({ text, needle }: { text: string; needle: string }) {
  if (!needle) return <>{text}</>;
  const folded = fold(text);
  if (folded.length !== text.length) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (let i = folded.indexOf(needle); i !== -1; i = folded.indexOf(needle, i + needle.length)) {
    parts.push(text.slice(at, i), <mark key={i} className="rounded-sm bg-warning-soft px-0.5 text-fg">{text.slice(i, i + needle.length)}</mark>);
    at = i + needle.length;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

function ResponseList({ responses }: { responses: Array<{ who: { key: string; name: string; code: string; anonymous: boolean }; answer: string }> }) {
  return (
    <div className="mt-2 max-h-[320px] overflow-y-auto rounded-lg border border-border">
      <table className="w-full text-[13px]">
        <tbody className="divide-y divide-border">
          {responses.map((r) => (
            <tr key={r.who.key} className="align-top">
              <td className="w-[40%] px-3 py-1.5 text-fg-muted">
                {r.who.name}
                {!r.who.anonymous && r.who.code && !r.who.name.includes(r.who.code) && <span className="ml-1 text-fg-subtle">({r.who.code})</span>}
              </td>
              <td className="px-3 py-1.5 break-words text-fg">{r.answer || <span className="text-fg-subtle">–</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------ export

const item =
  'flex cursor-default items-start gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] text-fg outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-2 mobile:min-h-11 mobile:items-center mobile:rounded-lg mobile:px-3 mobile:text-[14.5px] [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-fg-subtle mobile:[&>svg]:mt-0';
const panel = 'z-50 w-[290px] max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto animate-pop rounded-xl border border-border bg-surface p-1 shadow-pop mobile:w-[320px] mobile:max-w-[calc(100vw-16px)]';
const label = 'px-2.5 pt-1.5 pb-1 text-[11.5px] font-medium text-fg-subtle';

const ICONS: Record<ExportFormat, React.ReactNode> = {
  pdf: <Printer />,
  html: <FileCode2 />,
  'csv-responses': <FileSpreadsheet />,
  'csv-summary': <Sheet />,
  markdown: <FileText />,
  json: <Braces />,
};

function ExportMenu({ results, filter }: { results: QuestionnaireResults; filter: ResultFilter }) {
  const [withResponses, setWithResponses] = useState(false);
  const run = (format: ExportFormat) => {
    const options = { filter, includeResponses: withResponses };
    const name = exportName(results);
    if (format === 'pdf') printHtml(toHtml(results, options), name);
    // The phone's share sheet can be dismissed; nothing to report then.
    else downloadText(render(format, results, options), `${name}.${FORMATS[format].ext}`, FORMATS[format].type).catch(() => {});
  };
  const filtered = isFiltered(filter);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="secondary" size="sm"><Download /> Eksportér <ChevronDown className="!size-3.5 text-fg-subtle" /></Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} collisionPadding={clearOfBars(8)} className={panel}>
          {filtered && <DropdownMenu.Label className={cn(label, 'text-accent-soft-fg')}>Kun de filtrerede respondenter eksporteres</DropdownMenu.Label>}
          <DropdownMenu.Label className={label}>Rapport</DropdownMenu.Label>
          {(['pdf', 'html', 'markdown'] as const).filter((f) => f !== 'pdf' || !isMobile).map((f) => <ExportItem key={f} format={f} onSelect={() => run(f)} />)}
          <DropdownMenu.CheckboxItem
            checked={withResponses}
            onSelect={(e) => {
              e.preventDefault();
              setWithResponses((v) => !v);
            }}
            className={cn(item, 'items-center')}
          >
            <span className={cn('flex size-4 items-center justify-center rounded border text-[10px]', withResponses ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong')}>{withResponses ? '✓' : ''}</span>
            <span className="text-fg-muted">Medtag tabel med alle besvarelser</span>
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
          <DropdownMenu.Label className={label}>Data</DropdownMenu.Label>
          {(['csv-responses', 'csv-summary', 'json'] as const).map((f) => <ExportItem key={f} format={f} onSelect={() => run(f)} />)}
          {(results.links.excelAll || results.links.excelMatrix) && (
            <>
              <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
              <DropdownMenu.Label className={label}>Fra Lectio (alle respondenter)</DropdownMenu.Label>
              {results.links.excelAll && (
                <DropdownMenu.Item asChild className={item}>
                  <a href={results.links.excelAll} target="_blank" rel="noreferrer"><ExternalLink /> Excel – alle svar</a>
                </DropdownMenu.Item>
              )}
              {results.links.excelMatrix && (
                <DropdownMenu.Item asChild className={item}>
                  <a href={results.links.excelMatrix} target="_blank" rel="noreferrer"><ExternalLink /> Excel – matrix</a>
                </DropdownMenu.Item>
              )}
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function ExportItem({ format, onSelect }: { format: ExportFormat; onSelect: () => void }) {
  const f = FORMATS[format];
  return (
    <DropdownMenu.Item className={item} onSelect={onSelect}>
      {ICONS[format]}
      <span className="min-w-0">
        <span className="block font-medium">{f.label}</span>
        <span className="block text-[12px] text-fg-muted">{f.hint}</span>
      </span>
    </DropdownMenu.Item>
  );
}

/** Prints a standalone document through a hidden frame; the browser offers "Gem som PDF". */
function printHtml(html: string, title: string) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  frame.srcdoc = html;
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) return;
    // The saved PDF is named after the top document's title in Chrome.
    const previous = document.title;
    document.title = title;
    const done = () => {
      document.title = previous;
      setTimeout(() => frame.remove(), 1000);
    };
    win.addEventListener('afterprint', done, { once: true });
    win.focus();
    win.print();
    // Firefox and Safari may not fire afterprint for a frame.
    setTimeout(() => document.title === title && done(), 60_000);
  };
  document.body.appendChild(frame);
}

function ResultsSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Indlæser resultater">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-8 w-80 max-w-full" />
      <div className="grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[76px] rounded-xl" />)}
      </div>
      {[0, 1].map((i) => (
        <Card key={i} className="space-y-3 px-5 py-4">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-4/5" />
          <Skeleton className="h-6 w-3/5" />
        </Card>
      ))}
    </div>
  );
}
