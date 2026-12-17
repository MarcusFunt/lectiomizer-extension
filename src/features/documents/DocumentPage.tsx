// One document (dokumentrediger.aspx): the file shown in the app, its details,
// comment and "offentlig", who it is shared with (and whether they may edit it,
// and in which of their folders it lies), replacing the file and deleting it.
// /documents/new?folder=… is Lectio's "Ny fil": the same page before saving.
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, CheckCircle2, CloudUpload, ExternalLink, FileUp, LoaderCircle, Lock, Plus, Save, Search, Share2, Trash2, X } from 'lucide-react';
import { Page, PageHeader } from '@/components/ui/page';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { Badge } from '@/components/ui/badge';
import { uploadDocument } from '@/lib/lectio/client';
import { useSchoolId } from '@/lib/lectio/query';
import { documentPath, documentsPath, newDocumentPath, pageUrl } from '@/lib/lectio/paths';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { useDarkClass } from '@/features/schedule/hooks';
import { AttachmentView } from '@/features/messages/AttachmentView';
import { searchDirectory } from '@/features/messages/model';
import type { Recipient } from '@/features/messages/types';
import { formFields, initialForm, readDocument, usePageAction, useDocument, useRefreshDocuments, useShareDirectory, type DocumentData, type DocumentForm } from './model';
import { DocIcon, ErrorText, Fact, affiliationIcon } from './parts';

const KIND_LABEL: Record<string, string> = { student: 'Elev', teacher: 'Lærer', team: 'Hold', group: 'Gruppe', user: 'Bruger', other: '' };

export default function DocumentPage() {
  useDarkClass();
  const school = useSchoolId();
  const navigate = useNavigate();
  const { id = null } = useParams();
  const [params] = useSearchParams();
  const folderId = params.get('folder');
  const { data: loaded, isPending, error, refetch } = useDocument(id, folderId);
  const lectioUrl = pageUrl(school, id ? documentPath(id, folderId) : folderId ? newDocumentPath(folderId) : documentsPath());
  const back = () => (window.history.length > 1 ? navigate(-1) : navigate(folderId ? `/documents?folder=${encodeURIComponent(folderId)}` : '/documents'));

  if (!id && !folderId) {
    return (
      <Page>
        <Card>
          <ErrorState error={new Error('Der er ikke valgt en mappe til den nye fil.')} href={pageUrl(school, documentsPath())} />
        </Card>
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        eyebrow={
          // The phone app's top bar has the back button.
          isMobile ? undefined : (
            <button type="button" onClick={back} className="inline-flex items-center gap-1 hover:text-fg">
              <ArrowLeft className="size-3.5" /> Dokumenter
            </button>
          )
        }
        title={id ? loaded?.data.file?.name || 'Dokument' : 'Ny fil'}
        description={id ? (loaded?.data.editable ? 'Se, del og ret dokumentet' : loaded ? 'Du kan se dokumentet, men ikke ændre det' : undefined) : 'Upload en fil til mappen'}
        actions={
          <Button variant="ghost" size="sm" asChild>
            <a href={lectioUrl} target="_blank" rel="noreferrer">
              <ExternalLink /> Åbn i Lectio
            </a>
          </Button>
        }
      />
      {isPending ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]" aria-busy="true" aria-label="Indlæser dokumentet">
          <Skeleton className="h-[420px]" />
          <Skeleton className="h-[320px]" />
        </div>
      ) : !loaded ? (
        <Card>
          <ErrorState error={error} onRetry={() => refetch()} href={lectioUrl} />
        </Card>
      ) : (
        <DocumentForm key={loaded.url} loaded={loaded} onClosed={(folder) => navigate(folder ? `/documents?folder=${encodeURIComponent(folder)}` : '/documents', { replace: true })} />
      )}
    </Page>
  );
}

type Loaded = NonNullable<ReturnType<typeof useDocument>['data']>;

function DocumentForm({ loaded, onClosed }: { loaded: Loaded; onClosed: (folderId: string | null) => void }) {
  const data = loaded.data;
  const action = usePageAction(loaded, readDocument);
  const refresh = useRefreshDocuments();
  const [form, setForm] = useState<DocumentForm>(() => initialForm(data));
  const [saved, setSaved] = useState(false);
  const commentId = useId();
  // Resuming a hidden view reconnects effects. Reset only for a new page.
  const previous = useRef(loaded);
  useEffect(() => {
    if (previous.current.doc === loaded.doc && previous.current.data === loaded.data) return;
    previous.current = loaded;
    setForm(initialForm(loaded.data));
  }, [loaded]);

  const dirty = (() => {
    const start = initialForm(data);
    return start.comment !== form.comment || start.isPublic !== form.isPublic || JSON.stringify(start.canEdit) !== JSON.stringify(form.canEdit) || JSON.stringify(start.folders) !== JSON.stringify(form.folders);
  })();
  const busy = action.isPending;
  // A replacement file chosen but not saved yet: Lectio shows its name without a link.
  const newFile = !data.isNew && !!data.file && !data.file.href;

  const run = (target: { target: string; argument: string }, extra: Array<[string, string]> = [], opts: { expectClose?: boolean; what?: string } = {}) => {
    const { fields, omit } = formFields(data, form);
    setSaved(false);
    return action.mutateAsync({ ...target, fields: [...fields, ...extra], omit, ...opts }).then((result) => {
      if (result.closed) onClosed(result.folderId || data.folderId);
      return result;
    });
  };

  const save = () => {
    if (data.isNew) {
      if (data.save) run(data.save, [], { expectClose: true, what: 'filen' }).catch(() => {});
      return;
    }
    const target = data.apply || data.save;
    if (!target) return;
    run(target, [], { expectClose: !data.apply, what: 'ændringerne' })
      .then((result) => {
        if (!result.closed) {
          setSaved(true);
          refresh();
        }
      })
      .catch(() => {});
  };

  const remove = () => {
    if (!data.remove) return;
    if (!window.confirm('Vil du slette dokumentet? Det bliver også fjernet for alle, det er delt med. Det kan ikke fortrydes.')) return;
    run(data.remove, [], { expectClose: true, what: 'sletningen' }).catch(() => {});
  };

  const file = data.file?.href ? { name: data.file.name, href: data.file.href, size: data.size } : null;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_360px]">
      <div className="min-w-0 space-y-4">
        {file ? (
          <div className="[&>div]:w-full!">
            <AttachmentView file={file} />
          </div>
        ) : null}
        {data.chooser && <FileChooser data={data} loaded={loaded} busy={busy} onChoose={(id) => run({ target: data.chooser!.target, argument: data.chooser!.argument }, [[data.chooser!.field, JSON.stringify({ serializedId: id })]])} />}
        <Card>
          <CardHeader title="Detaljer" />
          <CardBody className="space-y-4">
            <dl className="divide-y divide-border/60">
              <Fact label="Fil">
                {data.file ? (
                  <span className="flex min-w-0 items-center gap-2">
                    <DocIcon name={data.file.name} className="size-7" />
                    <span className="truncate font-medium">{data.file.name}</span>
                  </span>
                ) : (
                  <span className="text-fg-muted">Ingen fil valgt endnu</span>
                )}
              </Fact>
              <Fact label="Størrelse">{data.size}</Fact>
              <Fact label="Oprettet af">{data.created}</Fact>
              <Fact label="Ændret">{data.changed?.text}</Fact>
            </dl>
            <div className="space-y-1.5">
              <label htmlFor={commentId} className="text-[12.5px] font-medium text-fg-muted">
                Kommentar
              </label>
              {data.editable ? (
                <Textarea
                  id={commentId}
                  value={form.comment}
                  maxLength={1000}
                  disabled={busy}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, comment: e.target.value }));
                    setSaved(false);
                  }}
                  placeholder="Skriv en kommentar til dokumentet…"
                  rows={3}
                />
              ) : (
                <p id={commentId} className="text-[13.5px] text-fg">
                  {data.comment.value || <span className="text-fg-subtle">Ingen kommentar</span>}
                </p>
              )}
            </div>
            {data.isPublic.field && (
              <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <span>
                  <span className="block text-[13.5px] font-medium text-fg">Offentlig</span>
                  <span className="block text-[12.5px] text-fg-muted">Kan ses af anonyme brugere, der har linket</span>
                </span>
                <Switch
                  label="Offentlig"
                  checked={form.isPublic}
                  disabled={busy || data.isPublic.disabled}
                  onChange={(on) => {
                    setForm((f) => ({ ...f, isPublic: on }));
                    setSaved(false);
                  }}
                />
              </label>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="space-y-4 lg:sticky lg:top-4">
        <Sharing data={data} form={form} setForm={(f) => { setForm(f); setSaved(false); }} busy={busy} onAdd={(item) => data.add?.target && data.add.input && data.add.id ? run({ target: data.add.target, argument: '' }, [[data.add.input, item.title], [data.add.id, item.key]]).catch(() => {}) : undefined} onRemove={(t) => run(t).catch(() => {})} pagePath={data.isNew ? null : documentPath(data.id!, data.folderId)} />
        <Card className="space-y-3 p-4">
          {data.errors.map((e) => (
            <ErrorText key={e} error={e} />
          ))}
          <ErrorText error={action.error} />
          {saved && !dirty && !newFile && !busy && (
            <p role="status" className="flex items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-[13px] text-success-soft-fg animate-in">
              <CheckCircle2 className="size-4 shrink-0" /> Gemt i Lectio
            </p>
          )}
          {data.editable ? (
            <div className="flex flex-wrap items-center gap-2">
              {data.remove && !data.isNew && (
                <Button variant="ghost" className="text-danger hover:bg-danger-soft hover:text-danger" disabled={busy} onClick={remove}>
                  <Trash2 /> Slet
                </Button>
              )}
              <span className="flex-1" />
              <Button variant="primary" disabled={busy || (data.isNew ? !data.file : !dirty && !newFile)} onClick={save}>
                {busy ? <LoaderCircle className="animate-spin" /> : data.isNew ? <FileUp /> : <Save />}
                {data.isNew ? 'Gem i mappen' : 'Gem ændringer'}
              </Button>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-[13px] text-fg-muted">
              <Lock className="size-4 shrink-0 text-fg-subtle" /> Kun den, der har lagt dokumentet op, kan ændre det.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

function FileChooser({ data, loaded, busy, onChoose }: { data: DocumentData; loaded: Loaded; busy: boolean; onChoose: (serializedId: string) => Promise<unknown> }) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const working = busy || !!uploading;

  const pick = async (files: FileList | null | undefined) => {
    const file = files?.[0];
    if (!file || working) return;
    setError(null);
    setUploading(file.name);
    try {
      const id = await uploadDocument(loaded.url, file);
      await onChoose(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Kunne ikke uploade ${file.name}`);
    } finally {
      setUploading(null);
      if (input.current) input.current.value = '';
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void pick(e.dataTransfer.files);
  };

  if (!data.isNew) {
    return (
      <Card
        className={cn('flex flex-wrap items-center gap-3 px-4 py-3 transition-colors', dragging && 'border-accent bg-accent-soft/50')}
        onDragOver={(e) => {
          e.preventDefault();
          if (!working) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <span className="min-w-0 flex-1 text-[13px] text-fg-muted">
          {uploading ? `Uploader ${uploading}…` : data.file && !data.file.href ? `${data.file.name} er klar. Den gemmes, når du trykker Gem ændringer.` : isMobile ? 'Ny version? Vælg filen.' : 'Ny version? Træk filen hertil, eller vælg den.'}
        </span>
        <Button size="sm" disabled={working} onClick={() => input.current?.click()}>
          {uploading ? <LoaderCircle className="animate-spin" /> : <CloudUpload />} Erstat fil
        </Button>
        <input ref={input} type="file" className="sr-only" tabIndex={-1} disabled={working} onChange={(e) => void pick(e.target.files)} />
        {error && (
          <div className="w-full">
            <ErrorText error={error} />
          </div>
        )}
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          if (!working) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed px-4 py-7 text-center transition-colors',
          dragging ? 'border-accent bg-accent-soft/60' : 'border-border-strong/70 bg-surface-2/40 hover:border-accent/60 hover:bg-surface-2',
          working && 'pointer-events-none opacity-60',
        )}
      >
        <span className={cn('flex size-10 items-center justify-center rounded-xl', dragging ? 'bg-accent text-accent-fg' : 'bg-surface text-fg-muted shadow-card ring-1 ring-border')}>
          {uploading ? <LoaderCircle className="size-5 animate-spin" /> : <CloudUpload className="size-5" />}
        </span>
        <span className="text-[13.5px] font-medium text-fg">
          {uploading ? `Uploader ${uploading}…` : dragging ? 'Slip filen her' : data.file ? `${data.file.name} er valgt – vælg en anden?` : isMobile ? 'Vælg en fil' : 'Træk en fil hertil'}
        </span>
        {!uploading && (
          <span className="text-[12.5px] text-fg-muted">
            {isMobile ? (
              'fra telefonen, iCloud eller Drev'
            ) : (
              <>
                eller <span className="font-medium text-accent-soft-fg underline decoration-accent/40 underline-offset-2">vælg fra computeren</span>
              </>
            )}
          </span>
        )}
        <input ref={input} type="file" className="sr-only" disabled={working} onChange={(e) => void pick(e.target.files)} />
      </label>
      {error && (
        <div className="mt-3">
          <ErrorText error={error} />
        </div>
      )}
    </Card>
  );
}

function Sharing({
  data, form, setForm, busy, onAdd, onRemove, pagePath,
}: {
  data: DocumentData;
  form: DocumentForm;
  setForm: (f: DocumentForm) => void;
  busy: boolean;
  onAdd: (item: Recipient) => void;
  onRemove: (target: { target: string; argument: string }) => void;
  pagePath: string | null;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(false);
  const canAdd = data.editable && !!data.add?.target;
  const directory = useShareDirectory(canAdd && active, pagePath ?? (data.folderId ? newDocumentPath(data.folderId) : null));
  const known = new Set(data.affiliations.map((a) => a.name.toLocaleLowerCase('da')));
  const results = searchDirectory(directory.data ?? [], query, (item) => known.has(item.title.toLocaleLowerCase('da')) || data.affiliations.some((a) => !!a.id && a.id === item.key));

  return (
    <Card>
      <CardHeader icon={<Share2 />} title="Delt med" description={data.affiliations.length ? `${data.affiliations.length} ${data.affiliations.length === 1 ? 'tilknytning' : 'tilknytninger'}` : 'Kun dig'} />
      <CardBody className="space-y-3">
        {data.affiliations.length > 0 && (
          <ul className="divide-y divide-border/60">
            {data.affiliations.map((a, i) => {
              const Icon = affiliationIcon(a.kind);
              const box = a.canEdit.field;
              const select = a.folder?.field;
              return (
                <li key={a.id + i} className="space-y-2 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-muted">
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-fg">{a.name}</span>
                      {KIND_LABEL[a.kind] && <span className="block text-[11.5px] text-fg-subtle">{KIND_LABEL[a.kind]}</span>}
                    </span>
                    {box && (
                      a.canEdit.disabled ? (
                        <Badge tone={a.canEdit.checked ? 'accent' : 'neutral'}>{a.canEdit.checked ? 'Kan redigere' : 'Kan læse'}</Badge>
                      ) : (
                        <label className="flex items-center gap-1.5 text-[12px] text-fg-muted" title="Må ændre dokumentet">
                          Redigere
                          <Switch label={`${a.name} må redigere`} checked={!!form.canEdit[box]} disabled={busy} onChange={(on) => setForm({ ...form, canEdit: { ...form.canEdit, [box]: on } })} />
                        </label>
                      )
                    )}
                    {a.remove && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Fjern ${a.name}`} title="Fjern tilknytning" disabled={busy} onClick={() => onRemove(a.remove!)}>
                        <X />
                      </Button>
                    )}
                  </div>
                  {select && a.folder!.options.length > 1 && (
                    <label className="flex items-center gap-2 pl-[42px] text-[12px] text-fg-muted">
                      Mappe
                      <Select
                        aria-label={`Mappe hos ${a.name}`}
                        value={form.folders[select] ?? a.folder!.value}
                        disabled={busy}
                        onChange={(e) => setForm({ ...form, folders: { ...form.folders, [select]: e.target.value } })}
                        className="min-w-0 flex-1 [&_select]:h-8 [&_select]:text-[12.5px]"
                      >
                        {a.folder!.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label === '\\' ? 'Øverste mappe' : o.label}
                          </option>
                        ))}
                      </Select>
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {canAdd && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
            <Input
              value={query}
              disabled={busy}
              onFocus={() => setActive(true)}
              onChange={(e) => {
                setActive(true);
                setQuery(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && results[0]) {
                  e.preventDefault();
                  onAdd(results[0]);
                  setQuery('');
                }
                if (e.key === 'Escape') setQuery('');
              }}
              placeholder="Del med lærer, elev, hold eller gruppe"
              aria-label="Del med lærer, elev, hold eller gruppe"
              className="pl-9"
            />
            {query.trim() && (
              <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-border bg-surface shadow-lg">
                {directory.isPending ? (
                  <p className="flex items-center gap-2 px-3 py-2.5 text-[13px] text-fg-muted">
                    <LoaderCircle className="size-4 animate-spin" /> Henter elever, lærere og hold…
                  </p>
                ) : directory.error ? (
                  <p className="px-3 py-2.5 text-[13px] text-danger">{directory.error.message}</p>
                ) : results.length ? (
                  <ul>
                    {results.map((item) => (
                      <li key={item.key}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] hover:bg-surface-2"
                          onClick={() => {
                            onAdd(item);
                            setQuery('');
                          }}
                        >
                          <Plus className="size-3.5 shrink-0 text-fg-subtle" />
                          <span className="min-w-0 flex-1 truncate text-fg">{item.title}</span>
                          {item.kind && <span className="shrink-0 text-[11.5px] text-fg-subtle">{item.kind}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-3 py-2.5 text-[13px] text-fg-muted">Ingen fundet</p>
                )}
              </div>
            )}
          </div>
        )}
        {data.editable && data.affiliations.some((a) => a.kind === 'team' || a.kind === 'group') && (
          <p className="text-[12px] text-fg-subtle">Fjernes et hold eller en gruppe, mister alle deltagerne adgang til dokumentet.</p>
        )}
      </CardBody>
    </Card>
  );
}
