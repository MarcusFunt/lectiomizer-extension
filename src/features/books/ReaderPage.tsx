// Reads an iBog in Lectiomizer's own layout: the table of contents, search,
// assignments and notes on the left, one page of the book at a time, and the
// next/previous page at the bottom. Remembers where the student stopped in
// each book. Highlights and notes are the student's own on ibog (services.ts).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, ListTree, Lock, Search, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmbedView } from '@/components/LinkEmbeds';
import { embedFor } from '@/components/embeds';
import { BookSummary } from './BookSummary';
import { BookVideoView } from './BookVideo';
import { flattenToc, type TocNode } from '@/lib/ibog/client';
import { TONE_LABEL, type Block, type BookImage, type Tone } from '@/lib/ibog/render';
import { colorHex, type Highlight } from '@/lib/ibog/services';
import { markHighlights, readSelection, type Selected } from '@/lib/ibog/anchor';
import { cn } from '@/lib/cn';
import { useDarkClass } from '@/features/schedule/hooks';
import { useBook, useBookPage, useFavorites, useHighlights, useProgress, useReaderSettings, type ReaderSettings } from './ibog';
import { IbogAccessCard } from './IBooks';
import { CloseButton, HighlightPopover, SettingsMenu, SidePanel, SpeechBar, type PanelTab, type Pop } from './ReaderTools';
import { useReadAloud } from './speech';
import { StudienetRelated } from '@/features/studienet/StudienetRelated';

const FONT_FAMILY: Record<ReaderSettings['font'], string> = {
  sans: 'inherit',
  serif: "'Iowan Old Style', 'Charter', 'Source Serif 4', Georgia, 'Times New Roman', serif",
  readable: "'Atkinson Hyperlegible', Verdana, 'Segoe UI', Tahoma, sans-serif",
};
const WIDTH: Record<ReaderSettings['width'], string> = { narrow: '640px', normal: '760px', wide: '940px' };

export default function ReaderPage() {
  useDarkClass();
  const host = (useParams().host || '').toLowerCase();
  const [params, setParams] = useSearchParams();
  const book = useBook(host);
  const { progress, remember } = useProgress();
  const { favorites, toggle } = useFavorites();
  const { settings, change } = useReaderSettings();
  const [drawer, setDrawer] = useState(false);
  const [tab, setTab] = useState<PanelTab>('toc');
  const [query, setQuery] = useState('');

  const asked = Number(params.get('page')) || null;
  const cid = Number(params.get('c')) || null;
  const pageId = asked ?? progress[host]?.page ?? book.data?.frontId ?? null;
  const page = useBookPage(host, pageId, !!book.data);

  const flat = useMemo(() => (book.data ? flattenToc(book.data.toc) : []), [book.data]);
  const pageOrder = useMemo(() => new Map(flat.map((n, i) => [n.id, i])), [flat]);
  const index = flat.findIndex((n) => n.id === pageId);
  const front: TocNode | null = book.data ? { id: book.data.frontId, title: book.data.title || 'Forside', locked: false, children: [] } : null;
  const prev = index > 0 ? flat[index - 1] : index === 0 ? front : null;
  const next = index >= 0 ? flat[index + 1] : pageId === book.data?.frontId ? flat[0] : undefined;
  // Fetch the next page while this one is being read.
  useBookPage(host, next?.id ?? null, !!page.data);

  const go = useCallback(
    (id: number, to?: number | null) => {
      setParams(to ? { page: String(id), c: String(to) } : { page: String(id) });
      setDrawer(false);
    },
    [setParams],
  );
  const openPanel = (t: PanelTab) => {
    setTab(t);
    setDrawer(true);
  };

  useEffect(() => {
    if (page.data && pageId) remember(host, pageId, page.data.title);
  }, [page.data, pageId, host, remember]);

  // ← and → turn the page.
  const turn = useRef<{ prev?: TocNode | null; next?: TocNode | null }>({});
  turn.current = { prev, next };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      const to = e.key === 'ArrowLeft' ? turn.current.prev : e.key === 'ArrowRight' ? turn.current.next : null;
      if (to) {
        e.preventDefault();
        setParams({ page: String(to.id) });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setParams]);

  // ---------------------------------------------------------------- highlights

  const { highlights, query: hlQuery, add, update, remove } = useHighlights(book.data);
  const onPage = useMemo(() => highlights.filter((h) => h.pageId === pageId), [highlights, pageId]);
  const prose = useRef<HTMLDivElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const loaded = !!page.data && !page.isPending;

  useLayoutEffect(() => {
    if (prose.current && loaded) markHighlights(prose.current, onPage, colorHex);
  }, [onPage, loaded, page.data]);

  // Go to the element asked for (search, assignments, notes), else the top.
  useEffect(() => {
    if (!loaded) return;
    const el = cid ? prose.current?.querySelector(`[data-cid="${cid}"]`) : null;
    if (!el) {
      // Not `return window.scrollTo()`: newer browsers return a promise, which React takes for a clean-up.
      window.scrollTo({ top: 0 });
      return;
    }
    el.scrollIntoView({ block: 'center' });
    el.classList.remove('ib-flash');
    void (el as HTMLElement).offsetWidth;
    el.classList.add('ib-flash');
  }, [host, pageId, cid, loaded]);

  const [pop, setPop] = useState<Pop | null>(null);
  const selected = useRef<Selected | null>(null);
  const dragging = useRef(false);
  useEffect(() => setPop(null), [pageId]);

  const place = useCallback((rect: DOMRect) => {
    const w = wrapper.current!.getBoundingClientRect();
    const half = 150;
    return { x: Math.min(Math.max(rect.left + rect.width / 2 - w.left, half), w.width - half), y: rect.bottom - w.top + 8 };
  }, []);

  // Selecting text in the book shows the toolbar (also on touch, where there is no mouseup).
  useEffect(() => {
    const check = () => {
      if (dragging.current || !prose.current || !wrapper.current) return;
      const sel = readSelection(prose.current, window.getSelection());
      setPop((p) => {
        if (p && (p.kind === 'edit' || document.activeElement?.closest('[role="dialog"]'))) return p;
        selected.current = sel;
        return sel ? { kind: 'new', quote: sel.quote, anchor: window.getSelection()?.anchorNode ?? null, ...place(sel.rect) } : null;
      });
    };
    let t: ReturnType<typeof setTimeout>;
    const onChange = () => {
      clearTimeout(t);
      t = setTimeout(check, 250);
    };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('[role="dialog"]')) return;
      dragging.current = true;
    };
    const up = () => {
      if (!dragging.current) return;
      dragging.current = false;
      onChange();
    };
    document.addEventListener('selectionchange', onChange);
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointerup', up);
    return () => {
      clearTimeout(t);
      document.removeEventListener('selectionchange', onChange);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', up);
    };
  }, [place]);

  // Clicking a highlight opens it; clicking elsewhere closes it.
  const onArticleClick = (e: React.MouseEvent) => {
    const mark = (e.target as HTMLElement).closest('mark.ib-hl') as HTMLElement | null;
    if (!mark || !window.getSelection()?.isCollapsed) return;
    const h = highlights.find((x) => x.key === mark.dataset.hl);
    if (h) setPop({ kind: 'edit', highlight: h, anchor: mark, ...place(mark.getBoundingClientRect()) });
  };
  useEffect(() => {
    if (!pop || pop.kind !== 'edit') return;
    const close = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest('[role="dialog"]') && !t.closest('mark.ib-hl')) setPop(null);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [pop]);

  const done = () => {
    setPop(null);
    window.getSelection()?.removeAllRanges();
  };
  const addHighlight = (color: string, note: string) => {
    const sel = selected.current;
    if (!sel || !pageId || !page.data) return;
    add.mutate(
      { ...sel.draft, pageId, pageTitle: page.data.title, crumbs: page.data.crumbs.map((c) => c.title), color, note },
      { onSuccess: done },
    );
  };
  const updateHighlight = (h: Highlight) => {
    update.mutate(h);
    setPop((p) => (p?.kind === 'edit' ? { ...p, highlight: h } : p));
  };
  const deleteHighlight = (h: Highlight) => {
    remove.mutate(h);
    setPop(null);
  };

  // ---------------------------------------------------------------- reading aloud

  const article = useRef<HTMLElement>(null);
  const speech = useReadAloud(article, settings.voice, settings.rate);
  const { stop } = speech;
  useEffect(() => stop, [pageId, stop]);

  const favorite = favorites.includes(host);
  const original = `https://${host}/${pageId ? `?id=${pageId}` : ''}${cid ? `#c${cid}` : ''}`;

  if (book.error)
    return (
      <div className="mx-auto max-w-[760px] px-4 py-8 sm:px-8">
        <BackLink />
        <IbogAccessCard error={book.error} onRetry={() => book.refetch()} />
      </div>
    );

  const toc = book.data ? <Toc nodes={book.data.toc} current={pageId} onSelect={go} frontId={book.data.frontId} title={book.data.title} /> : <TocSkeleton />;
  const panel = (
    <SidePanel
      book={book.data}
      tab={tab}
      onTab={setTab}
      toc={toc}
      query={query}
      onQuery={setQuery}
      current={pageId}
      go={go}
      highlights={highlights}
      highlightsState={{ isPending: hlQuery.isPending && hlQuery.fetchStatus !== 'idle', error: hlQuery.error }}
      pageOrder={pageOrder}
      onDelete={(h) => remove.mutate(h)}
    />
  );

  return (
    <div className="flex min-h-full">
      {/* The contents sit beside the page from lg up, and on a foldable's inner screen in landscape
          (`mobile:md:`); otherwise they are a drawer. */}
      <aside className="sticky top-0 hidden h-dvh w-[300px] shrink-0 flex-col border-r border-border bg-surface-2/40 lg:flex mobile:top-[var(--chrome-top)] mobile:h-[var(--page-height)] mobile:md:flex">
        <div className="border-b border-border px-4 py-3">
          <BackLink />
        </div>
        {panel}
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden mobile:md:hidden">
          <div className="absolute inset-0 bg-black/30 animate-in" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[min(340px,90vw)] flex-col bg-surface shadow-pop animate-in mobile:pt-[var(--chrome-top)] mobile:pb-[var(--chrome-bottom)] mobile:pl-[env(safe-area-inset-left)]">
            <div className="flex h-12 items-center justify-between border-b border-border pr-2 pl-4">
              <span className="truncate text-sm font-semibold text-fg">{book.data?.title}</span>
              <CloseButton label="Luk" onClick={() => setDrawer(false)} />
            </div>
            {panel}
          </div>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full px-4 py-6 sm:px-8 sm:py-8" style={{ maxWidth: `calc(${WIDTH[settings.width]} + 4rem)` }}>
          <div className="mb-5 flex flex-wrap items-center gap-1.5">
            <div className="lg:hidden mobile:md:hidden">
              <BackLink />
            </div>
            <Button variant="secondary" size="sm" className="lg:hidden mobile:md:hidden" onClick={() => openPanel('toc')}>
              <ListTree /> Indhold
            </Button>
            <Button variant="secondary" size="icon-sm" className="lg:hidden mobile:md:hidden" aria-label="Søg i bogen" onClick={() => openPanel('search')}>
              <Search />
            </Button>
            <div className="min-w-0 flex-1 truncate text-[13px] text-fg-muted max-lg:hidden mobile:md:block">{book.data?.title}</div>
            <span className="flex-1 lg:hidden mobile:md:hidden" />
            <SettingsMenu settings={settings} change={change} voices={speech.voices} speech={speech} onRead={() => speech.start()} />
            <Button variant="ghost" size="sm" onClick={() => toggle(host)} aria-pressed={favorite} aria-label={favorite ? 'Fjern fra favoritter' : 'Gør til favorit'} className={cn(favorite && 'text-warning hover:text-warning')}>
              <Star className={cn(favorite && 'fill-current')} /> <span className="max-sm:hidden">{favorite ? 'Favorit' : 'Gør til favorit'}</span>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <a href={original} target="_blank" rel="noreferrer" aria-label="Åbn på ibog">
                <ExternalLink /> <span className="max-sm:hidden">Åbn på ibog</span>
              </a>
            </Button>
          </div>

          <div ref={wrapper} className="relative">
            {page.isPending || book.isPending ? (
              <PageSkeleton />
            ) : page.error ? (
              <IbogAccessCard error={page.error} onRetry={() => page.refetch()} />
            ) : page.data ? (
              <article
                ref={article}
                aria-labelledby="ib-title"
                className="ib-reader"
                style={{ '--book-font': FONT_FAMILY[settings.font], '--book-size': `${settings.size}px`, '--book-leading': settings.leading } as React.CSSProperties}
              >
                {pageId !== book.data?.frontId && (
                  <nav aria-label="Placering" className="mb-2 flex flex-wrap items-center gap-1 text-[12.5px] text-fg-subtle">
                    {page.data.crumbs.slice(1, -1).map((c) => (
                      <span key={c.id} className="flex items-center gap-1">
                        <button type="button" onClick={() => go(c.id)} className="hover:text-fg hover:underline">
                          {c.title}
                        </button>
                        <ChevronRight className="size-3" />
                      </span>
                    ))}
                    <span aria-current="page" className="font-medium tabular-nums" title="Sidens id i iBogens link">Side {pageId}</span>
                  </nav>
                )}
                <h1 id="ib-title" className="mb-6 text-[28px] leading-tight font-semibold tracking-[-0.025em] text-fg text-balance">
                  {pageId === book.data?.frontId ? book.data?.title || page.data.title : page.data.title}
                </h1>
                {!page.data.locked && page.data.blocks.length > 0 && (
                  <BookSummary key={host + '/' + pageId} host={host} id={page.data.id} page={page.data} />
                )}
                {page.data.locked && (
                  <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-[13.5px] text-warning-soft-fg">
                    <Lock className="mt-0.5 size-4 shrink-0" />
                    <span>Du har kun adgang til starten af denne side. Måske er din adgang til bogen udløbet.</span>
                  </div>
                )}
                <div ref={prose} className="prose-book" onClick={onArticleClick}>
                  <Blocks blocks={page.data.blocks} />
                </div>
                {!page.data.blocks.length && (
                  <p className="text-[14px] text-fg-muted">
                    Siden har ingen tekst, Lectiomizer kan vise.{' '}
                    <a className="text-accent-soft-fg underline" href={original} target="_blank" rel="noreferrer">
                      Åbn den på ibog
                    </a>
                    .
                  </p>
                )}
                {pageId !== book.data?.frontId && page.data.blocks.length > 0 && (
                  <StudienetRelated
                    className="mt-10"
                    topics={[page.data.title, ...page.data.crumbs.slice(1, -1).map((c) => c.title).reverse(), book.data?.title]}
                    subjects={[book.data?.title]}
                  />
                )}
                {pageId === book.data?.frontId && flat.length > 0 && (
                  <Card className="mt-8 p-3">
                    <h2 className="px-2 pb-2 text-[13px] font-semibold text-fg-muted">Indhold</h2>
                    <Toc nodes={book.data!.toc} current={pageId} onSelect={go} depth={1} />
                  </Card>
                )}
              </article>
            ) : null}

            {pop && (
              <HighlightPopover
                key={pop.kind === 'edit' ? pop.highlight.key : `new-${pop.quote}`}
                pop={pop}
                onClose={() => setPop(null)}
                onAdd={addHighlight}
                onUpdate={updateHighlight}
                onDelete={deleteHighlight}
                onRead={(from) => {
                  done();
                  speech.start(from);
                }}
                canRead={speech.supported}
                saving={add.isPending}
                error={add.error || update.error}
              />
            )}
          </div>

          {page.data && (prev || next) && (
            <nav aria-label="Bladre" className="mt-10 grid grid-cols-2 gap-3 border-t border-border pt-5">
              {prev ? <TurnButton dir="prev" node={prev} onClick={() => go(prev.id)} /> : <span />}
              {next ? <TurnButton dir="next" node={next} onClick={() => go(next.id)} /> : <span />}
            </nav>
          )}

          <SpeechBar state={speech.state} onPause={speech.pause} onResume={speech.resume} onStop={speech.stop} onPrev={speech.prev} onNext={speech.next} />
        </div>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/books" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-fg-muted hover:text-fg mobile:min-h-10 mobile:pr-2 mobile:text-[14.5px]">
      <ArrowLeft className="size-4" /> Bøger
    </Link>
  );
}

function TurnButton({ dir, node, onClick }: { dir: 'prev' | 'next'; node: TocNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('group flex min-w-0 flex-col rounded-lg border border-border px-3.5 py-2.5 transition-colors hover:border-border-strong hover:bg-surface-2', dir === 'next' ? 'col-start-2 items-end text-right' : 'items-start text-left')}
    >
      <span className="flex items-center gap-1 text-[12px] text-fg-subtle">
        {dir === 'prev' ? (
          <>
            <ChevronLeft className="size-3.5" /> Forrige
          </>
        ) : (
          <>
            Næste <ChevronRight className="size-3.5" />
          </>
        )}
      </span>
      <span className="mt-0.5 line-clamp-2 text-[14px] font-medium text-fg">{node.title}</span>
    </button>
  );
}

// ---------------------------------------------------------------- table of contents

function Toc({ nodes, current, onSelect, depth = 0, frontId, title }: { nodes: TocNode[]; current: number | null; onSelect: (id: number) => void; depth?: number; frontId?: number; title?: string }) {
  return (
    <ul className={cn(depth > 0 && 'ml-3 border-l border-border pl-1')}>
      {frontId != null && depth === 0 && <TocItem node={{ id: frontId, title: title || 'Forside', locked: false, children: [] }} current={current} onSelect={onSelect} depth={0} strong />}
      {nodes.map((n) => (
        <TocItem key={n.id} node={n} current={current} onSelect={onSelect} depth={depth} />
      ))}
    </ul>
  );
}

const contains = (n: TocNode, id: number | null): boolean => n.id === id || n.children.some((c) => contains(c, id));

function TocItem({ node, current, onSelect, depth, strong }: { node: TocNode; current: number | null; onSelect: (id: number) => void; depth: number; strong?: boolean }) {
  const active = node.id === current;
  const within = contains(node, current);
  const [open, setOpen] = useState(within);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (within) setOpen(true);
  }, [within]);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return (
    <li>
      <div className="flex items-start">
        {node.children.length > 0 ? (
          <button type="button" aria-label={open ? 'Fold sammen' : 'Fold ud'} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="mt-1.5 flex size-5 shrink-0 items-center justify-center rounded text-fg-subtle hover:bg-surface-3 hover:text-fg">
            <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
          </button>
        ) : (
          <span className="w-5 shrink-0" />
        )}
        <button
          ref={ref}
          type="button"
          onClick={() => {
            onSelect(node.id);
            if (node.children.length) setOpen(true);
          }}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'min-w-0 flex-1 rounded-md px-1.5 py-1 text-left text-[13.5px] leading-snug transition-colors',
            active ? 'bg-accent-soft font-medium text-accent-soft-fg' : 'text-fg-muted hover:bg-surface-3 hover:text-fg',
            (strong || depth === 0) && !active && 'text-fg',
            strong && 'font-semibold',
          )}
        >
          {node.title}
          {node.locked && <Lock className="ml-1 inline size-3 align-[-1px] text-fg-subtle" aria-label="Ingen adgang" />}
        </button>
      </div>
      {open && node.children.length > 0 && <Toc nodes={node.children} current={current} onSelect={onSelect} depth={depth + 1} />}
    </li>
  );
}

function TocSkeleton() {
  return (
    <div className="space-y-2 px-2">
      {Array.from({ length: 10 }, (_, i) => (
        <Skeleton key={i} className="h-5" style={{ width: `${60 + ((i * 37) % 35)}%` }} />
      ))}
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Indlæser siden">
      <Skeleton className="mb-6 h-8 w-2/3" />
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-4" style={{ width: `${80 + ((i * 13) % 20)}%` }} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- the page's blocks

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b) => (
        <BlockView key={`${b.kind}-${b.id}`} block={b} />
      ))}
    </>
  );
}

const TONE_CLASS: Record<Tone, string> = {
  assignment: 'ib-box ib-assignment',
  example: 'ib-box ib-example',
  rule: 'ib-box ib-rule',
  definition: 'ib-box ib-rule',
  facts: 'ib-box ib-facts',
  overview: 'ib-box ib-overview',
  source: 'ib-box ib-source-text',
  box: 'ib-box',
};

function Html({ html, className }: { html: string; className?: string }) {
  return <div className={className} data-hl-root="" dangerouslySetInnerHTML={{ __html: html }} />;
}

function Header({ html, tone, level = 2 }: { html: string; tone: Tone | null; level?: 2 | 3 }) {
  const label = tone ? TONE_LABEL[tone] : '';
  // "Opgave 1.3.1" already says what it is; don't add the label twice.
  const showLabel = label && !html.toLocaleLowerCase('da').includes(label.toLocaleLowerCase('da'));
  if (!html && !showLabel) return null;
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <H className="ib-header">
      {showLabel && <span className="ib-label">{label}</span>}
      {html && <span data-hl-root="" dangerouslySetInnerHTML={{ __html: html }} />}
    </H>
  );
}

function Credits({ html }: { html: string }) {
  return html ? <div className="ib-credits" dangerouslySetInnerHTML={{ __html: html }} /> : null;
}

function Images({ images }: { images: BookImage[] }) {
  return (
    <div className={cn('ib-images', images.length > 1 && 'grid gap-3 sm:grid-cols-2')}>
      {images.map((img) => (
        <figure key={img.src}>
          <a href={img.full} target="_blank" rel="noreferrer" title="Åbn billedet i stor størrelse">
            <img src={img.src} alt={img.alt} loading="lazy" decoding="async" />
          </a>
          {img.caption && <figcaption>{img.caption}</figcaption>}
        </figure>
      ))}
    </div>
  );
}

function BlockView({ block: b }: { block: Block }) {
  switch (b.kind) {
    case 'group':
      return (
        <section data-cid={b.id} className={b.tone ? TONE_CLASS[b.tone] : 'ib-box'}>
          <Header html={b.header} tone={b.tone} />
          <Blocks blocks={b.children} />
          <Credits html={b.credits} />
        </section>
      );
    case 'image':
      return (
        <figure data-cid={b.id} className="ib-figure">
          {b.header && <Header html={b.header} tone={null} level={3} />}
          <Images images={b.images} />
          {(b.label || b.caption) && (
            <figcaption>
              {b.label && <strong>{b.label}</strong>} {b.caption && <span data-hl-root="" dangerouslySetInnerHTML={{ __html: b.caption }} />}
            </figcaption>
          )}
          <Credits html={b.credits} />
        </figure>
      );
    case 'embed': {
      const title = b.header.replace(/<[^>]+>/g, '');
      const embed = b.video ? null : embedFor(b.url, title);
      return (
        <figure data-cid={b.id} className="ib-embed">
          {b.header && <Header html={b.header} tone={null} level={3} />}
          {b.video ? (
            <BookVideoView video={b.video} title={title} />
          ) : embed ? (
            <EmbedView embed={embed} />
          ) : (
            <a href={b.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5">
              <ExternalLink className="size-4" /> {new URL(b.url).hostname.replace(/^www\./, '')}
            </a>
          )}
          {(b.label || b.caption) && (
            <figcaption>
              {b.label && <strong>{b.label}</strong>} {b.caption && <span data-hl-root="" dangerouslySetInnerHTML={{ __html: b.caption }} />}
            </figcaption>
          )}
          <Credits html={b.credits} />
        </figure>
      );
    }
    case 'text': {
      const body = (
        <>
          <Header html={b.header} tone={b.tone} level={b.tone ? 3 : 2} />
          {b.images.length > 0 && !b.imagesBelow && <Images images={b.images} />}
          {b.html && <Html html={b.html} />}
          {b.images.length > 0 && b.imagesBelow && <Images images={b.images} />}
          <Credits html={b.credits} />
        </>
      );
      return b.tone ? (
        <section data-cid={b.id} className={TONE_CLASS[b.tone]}>
          {body}
        </section>
      ) : (
        <div data-cid={b.id} className="ib-text">
          {body}
        </div>
      );
    }
  }
}

