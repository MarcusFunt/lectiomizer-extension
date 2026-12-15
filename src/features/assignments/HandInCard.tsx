import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { CheckCircle2, CloudUpload, FileText, LoaderCircle, Lock, Paperclip, Send, X } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { useQueryClient } from '@tanstack/react-query';
import type { Loaded } from '@/lib/lectio/query';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { formatBytes, type AssignmentData } from './model';
import { InlineError } from './parts';
import { checkPendingSubmission, restoreSubmissionReview, submissionNeedsReview, submissionProblem, submitAssignmentFile, type SubmissionResult } from './submission';

export function HandInClosed() {
  return (
    <Card className="flex items-center gap-3 px-5 py-4 text-[13.5px] text-fg-muted">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-subtle">
        <Lock className="size-4" />
      </span>
      Afleveringen er lukket. Der kan ikke skrives flere indlæg.
    </Card>
  );
}

/** File hand-in: preparing an upload and obtaining a receipt are separate steps. */
export function HandInCard({ loaded, school, busy, lectioUrl }: { loaded: Loaded<AssignmentData>; school: string; busy: boolean; lectioUrl: string }) {
  const handIn = loaded.data.handIn!;
  const [comment, setComment] = useState(handIn.comment?.value?.trim() ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Extract<SubmissionResult, { status: 'confirmed' }>['receipt'] | null>(null);
  const [unknown, setUnknown] = useState(() => submissionNeedsReview(loaded.url));
  const [journalState, setJournalState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let current = true;
    setJournalState('loading');
    void restoreSubmissionReview(loaded.url).then((pending) => {
      if (current) { setUnknown(pending); setJournalState('ready'); }
    }, () => { if (current) setJournalState('error'); });
    return () => { current = false; };
  }, [loaded.url]);
  const client = useQueryClient();
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const commentId = useId();

  const canUpload = !!handIn.chooser && !loaded.data.group && !loaded.offline;
  const working = busy || uploading;
  const ready = canUpload && !!file && !unknown && journalState === 'ready';

  const pick = (files: FileList | null | undefined) => {
    const next = files?.[0];
    if (!next) return;
    setFile(next);
    setLocalError(null);
    setReceipt(null);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!working) pick(e.dataTransfer.files);
  };

  const submit = async () => {
    if (!ready || !file || working || attempt.current) return;
    const owner = client.getQueryState<string>(['session', school]);
    if (owner?.status !== 'success' || owner.fetchStatus !== 'idle' || !owner.data) {
      setLocalError('Elevkontoen er ikke bekræftet. Åbn opgaven i Lectio.');
      return;
    }
    const controller = new AbortController();
    attempt.current = controller;
    setUploading(true);
    setLocalError(null);
    setReceipt(null);
    try {
      const result = await submitAssignmentFile({ href: loaded.url, expectedStudent: owner.data, file, comment, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (result.status === 'unknown') {
        setUnknown(true);
        return;
      }
      setReceipt(result.receipt);
      setFile(null);
      setComment('');
      if (input.current) input.current.value = '';
      // Refresh status/history, but only the independent receipt above establishes success.
      void client.invalidateQueries({ queryKey: ['lectio', loaded.url] });
    } catch (e) {
      if (!controller.signal.aborted) setLocalError(e instanceof Error ? e.message : 'Afleveringen kunne ikke klargøres.');
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setUploading(false);
    }
  };

  const checkReceipt = async () => {
    if (attempt.current || !unknown) return;
    const controller = new AbortController();
    attempt.current = controller;
    setUploading(true);
    setLocalError(null);
    try {
      const result = await checkPendingSubmission(loaded.url, controller.signal);
      if (!controller.signal.aborted && result.status === 'confirmed') {
        setReceipt(result.receipt);
        setUnknown(false);
        setFile(null);
        setComment('');
      }
    } catch (error) {
      if (!controller.signal.aborted) setLocalError(error instanceof Error ? error.message : 'Afleveringen kunne ikke kontrolleres.');
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setUploading(false);
    }
  };

  return (
    <Card>
      <CardHeader icon={<Send />} title="Aflever" description="Brug officiel Lectio, hvis fristen er tæt på. Tjek altid, at den rigtige fil står under indlæg." />
      <CardBody className="space-y-4">
        <a href={lectioUrl} target="_blank" rel="noreferrer" className="inline-block text-[13px] font-medium text-accent-soft-fg underline underline-offset-2">
          Åbn den officielle aflevering i Lectio
        </a>
        {!canUpload && <p className="text-[13px] text-fg-muted">Aflever på den officielle side. Lectiomizer understøtter her kun enkeltfiler til åbne, individuelle opgaver, når du er online.</p>}
        {canUpload && (
          <div>
            {file ? (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/60 px-3 py-2.5 animate-in">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-soft-fg">
                  <FileText className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-medium text-fg">{file.name}</div>
                  <div className="text-[12px] tabular-nums text-fg-subtle">{formatBytes(file.size)}</div>
                </div>
                <Button variant="ghost" size="icon-sm" aria-label="Fjern fil" disabled={working} onClick={() => { setFile(null); if (input.current) input.current.value = ''; }}>
                  <X />
                </Button>
              </div>
            ) : (
              <label
                onDragOver={(e) => { e.preventDefault(); if (!working) setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={cn(
                  'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed px-4 py-7 text-center transition-colors',
                  dragging ? 'border-accent bg-accent-soft/60' : 'border-border-strong/70 bg-surface-2/40 hover:border-accent/60 hover:bg-surface-2',
                  working && 'pointer-events-none opacity-60',
                )}
              >
                <span className={cn('flex size-10 items-center justify-center rounded-xl transition-colors', dragging ? 'bg-accent text-accent-fg' : 'bg-surface text-fg-muted shadow-card ring-1 ring-border')}>
                  <CloudUpload className="size-5" />
                </span>
                <span className="text-[13.5px] font-medium text-fg">{dragging ? 'Slip filen her' : isMobile ? 'Vælg en fil' : 'Træk en fil hertil'}</span>
                <span className="text-[12.5px] text-fg-muted">
                  {/* A phone has nothing to drag from; the whole box opens the file picker. */}
                  {isMobile ? (
                    'fra telefonen, iCloud eller Drev'
                  ) : (
                    <>
                      eller <span className="font-medium text-accent-soft-fg underline decoration-accent/40 underline-offset-2">vælg fra computeren</span>
                    </>
                  )}
                </span>
                <input ref={input} type="file" className="sr-only" disabled={working} onChange={(e) => pick(e.target.files)} />
              </label>
            )}
          </div>
        )}

        {handIn.chosen && (
          <p className="flex items-center gap-2 text-[12.5px] text-fg-muted">
            <Paperclip className="size-3.5 text-fg-subtle" /> Valgt i Lectio: <span className="font-medium text-fg">{handIn.chosen}</span>
          </p>
        )}

        {canUpload && handIn.comment && (
          <div className="space-y-1.5">
            <label htmlFor={commentId} className="text-[12.5px] font-medium text-fg-muted">
              Kommentar <span className="font-normal text-fg-subtle">(valgfri)</span>
            </label>
            <Textarea
              id={commentId}
              value={comment}
              disabled={working}
              onChange={(e) => { setComment(e.target.value); setReceipt(null); }}

              placeholder="Skriv til din lærer…"
              rows={3}
            />
          </div>
        )}

        {journalState === 'error' && <p role="alert">Afleveringsstatus kunne ikke læses. Brug den officielle Lectio-side.</p>}
        {unknown && <Button variant="soft" type="button" disabled={working} onClick={checkReceipt}>Tjek status igen</Button>}
        {unknown && <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-warning-soft-fg">{submissionProblem}</p>}
        {localError && <InlineError error={localError} />}
        {receipt && (
          <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-[13px] text-success-soft-fg">
            <CheckCircle2 className="mr-1 inline size-4" /> Fil fundet i Lectios afleveringshistorik:{' '}
            <a href={receipt.href} target="_blank" rel="noreferrer" className="underline">{receipt.label || 'Se filen'}</a>
            {receipt.timeText ? ' (' + receipt.timeText + ')' : ''}. Kontrollér den officielle status, hvis afleveringstidspunktet er afgørende.
          </p>
        )}
        {canUpload && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-[12px] text-fg-subtle">Kommentar uden fil? Send den på den officielle side.</p>
            <Button variant="primary" disabled={!ready || working} onClick={submit} className="max-sm:w-full">
              {uploading ? <LoaderCircle className="animate-spin" /> : <CloudUpload />}
              {uploading ? 'Sender og tjekker i Lectio…' : 'Aflever dokument'}
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
