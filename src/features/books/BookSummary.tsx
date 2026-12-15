import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { chatReady, loadAccount } from '@/lib/agent/account';
import { readingPages } from '@/lib/ibog/links';
import { loadReaderPage, pageText } from '@/lib/ibog/text';
import { bookAssistantEnabled } from '@/lib/agent/tool-specs.js';
import type { ReaderPage } from '@/lib/ibog/render';

export function ReadingSummaries({ sources }: { sources: Parameters<typeof readingPages>[0] }) {
  if (!bookAssistantEnabled()) return null;
  const pages = readingPages(sources);
  return pages.map(({ host, id, label }) => (
    <BookSummary key={host + '/' + id} host={host} id={id} label={pages.length > 1 ? label : undefined} />
  ));
}

type BookSummaryProps = { host: string; id: number; page?: ReaderPage; label?: string };

export function BookSummary(props: BookSummaryProps) {
  return bookAssistantEnabled() ? <EnabledBookSummary {...props} /> : null;
}

function EnabledBookSummary({ host, id, page, label }: BookSummaryProps) {
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [setup, setSetup] = useState(false);
  useEffect(() => () => active.current?.abort(), []);

  async function toggle() {
    if (active.current) {
      active.current.abort();
      active.current = null;
      setBusy(false);
      return;
    }
    if (summary) return setOpen(!open);
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setBusy(true);
    setError('');
    setSetup(false);
    try {
      const account = await loadAccount();
      if (signal.aborted) return;
      if (!chatReady(account)) return setSetup(true);
      const source = page ?? await loadReaderPage(host, id, signal);
      const text = pageText(source);
      const { summarizePage } = await import('../chat/jobs');
      signal.throwIfAborted();
      const result = await summarizePage(text, account, signal);
      if (!signal.aborted) {
        setSummary(result);
        setOpen(true);
      }
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error ? e.message : 'Kunne ikke opsummere siden.');
    } finally {
      if (!signal.aborted) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div className={page ? 'mb-5' : 'mt-2'}>
      <Button size="sm" variant="soft" className="max-w-full" onClick={toggle} aria-expanded={open}
        title={busy ? 'Stop opsummeringen' : 'Send sidens tekst til din valgte AI-udbyder for at få en opsummering'}>
        {busy ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
        <span className="truncate">{busy ? 'Stop opsummering' : open ? 'Skjul opsummering' : summary ? 'Vis opsummering' : label ? 'Opsummér' : 'Opsummér siden'}{label && ' · ' + label}</span>
      </Button>
      {setup && <p className="mt-2 text-sm text-fg-muted"><a className="underline" href="#/chat">Tilslut Assistenten</a> for at få en opsummering.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error} {!page && <a className="underline" href={`#/books/read/${host}?page=${id}`}>Åbn bogsiden</a>}</p>}
      {open && <div className="mt-2 rounded-lg bg-surface-2 px-4 py-3 text-sm leading-relaxed whitespace-pre-line text-fg" role="status">
        <p className="mb-1 text-xs font-medium text-fg-muted">AI-opsummering · Tjek vigtige detaljer i bogen</p>
        {summary}
      </div>}
    </div>
  );
}
