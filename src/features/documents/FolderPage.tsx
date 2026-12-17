// A document folder (DokumentFolderRediger.aspx): create one ("Ny mappe"),
// rename it, change its comment, make it public, move it or delete it.
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ExternalLink, FolderPlus, LoaderCircle, Save, Trash2 } from 'lucide-react';
import { Page, PageHeader } from '@/components/ui/page';
import { Card, CardBody } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { useSchoolId } from '@/lib/lectio/query';
import { isMobile } from '@/lib/platform';
import { documentsPath, folderEditPath, newFolderPath, pageUrl } from '@/lib/lectio/paths';
import { useDarkClass } from '@/features/schedule/hooks';
import { readFolderForm, useFolderForm, usePageAction, type FolderEditData } from './model';
import { ErrorText } from './parts';

export default function FolderPage() {
  useDarkClass();
  const school = useSchoolId();
  const navigate = useNavigate();
  const { id = null } = useParams();
  const [params] = useSearchParams();
  const parentId = id ? null : params.get('parent');
  const { data: loaded, isPending, error, refetch } = useFolderForm(id, parentId);
  const lectioUrl = pageUrl(school, id ? folderEditPath(id) : parentId ? newFolderPath(parentId) : documentsPath());
  const back = id || parentId;

  return (
    <Page className="max-w-[720px]">
      <PageHeader
        eyebrow={
          // The phone app's top bar has the back button.
          isMobile ? undefined : (
            <button type="button" onClick={() => navigate(back ? `/documents?folder=${encodeURIComponent(back)}` : '/documents')} className="inline-flex items-center gap-1 hover:text-fg">
              <ArrowLeft className="size-3.5" /> Dokumenter
            </button>
          )
        }
        title={id ? loaded?.data.name.value || 'Rediger mappe' : 'Ny mappe'}
        actions={
          <Button variant="ghost" size="sm" asChild>
            <a href={lectioUrl} target="_blank" rel="noreferrer">
              <ExternalLink /> Åbn i Lectio
            </a>
          </Button>
        }
      />
      {!id && !parentId ? (
        <Card>
          <ErrorState error={new Error('Der er ikke valgt en mappe at oprette den nye mappe i.')} />
        </Card>
      ) : isPending ? (
        <Skeleton className="h-80" />
      ) : !loaded ? (
        <Card>
          <ErrorState error={error} onRetry={() => refetch()} href={lectioUrl} />
        </Card>
      ) : (
        <FolderForm key={loaded.url} loaded={loaded} onClosed={(folder) => navigate(folder ? `/documents?folder=${encodeURIComponent(folder)}` : '/documents', { replace: true })} fallback={back} />
      )}
    </Page>
  );
}

type Loaded = NonNullable<ReturnType<typeof useFolderForm>['data']>;

function FolderForm({ loaded, onClosed, fallback }: { loaded: Loaded; onClosed: (folderId: string | null) => void; fallback: string | null }) {
  const data: FolderEditData = loaded.data;
  const action = usePageAction(loaded, readFolderForm);
  const [name, setName] = useState(data.name.value);
  const [comment, setComment] = useState(data.comment.value);
  const [isPublic, setPublic] = useState(data.isPublic.checked);
  const [placement, setPlacement] = useState(data.placement?.value ?? '');
  const nameId = useId();
  const commentId = useId();
  const placeId = useId();
  const previous = useRef(data);
  useEffect(() => {
    if (previous.current === data) return;
    previous.current = data;
    setName(data.name.value);
    setComment(data.comment.value);
    setPublic(data.isPublic.checked);
    setPlacement(data.placement?.value ?? '');
  }, [data]);
  const busy = action.isPending;

  const fields = (): { fields: Array<[string, string]>; omit: string[] } => {
    const out: Array<[string, string]> = [];
    const omit: string[] = [];
    if (data.name.field) out.push([data.name.field, name.trim()]);
    if (data.comment.field) out.push([data.comment.field, comment]);
    if (data.isPublic.field) (isPublic ? out.push([data.isPublic.field, 'on']) : omit.push(data.isPublic.field));
    if (data.placement?.field && placement) out.push([data.placement.field, placement]);
    return { fields: out, omit };
  };

  const save = () => {
    if (!data.save || !name.trim()) return;
    action
      .mutateAsync({ ...data.save, ...fields(), expectClose: true, what: 'mappen' })
      .then((r) => r.closed && onClosed(r.folderId || data.id || fallback))
      .catch(() => {});
  };

  const remove = () => {
    if (!data.remove) return;
    if (!window.confirm(`Vil du slette mappen “${data.name.value}”?`)) return;
    action
      .mutateAsync({ ...data.remove, ...fields(), expectClose: true, what: 'sletningen' })
      .then((r) => r.closed && onClosed(r.folderId && r.folderId !== data.id ? r.folderId : null))
      .catch(() => {});
  };

  return (
    <Card>
      <CardBody className="space-y-4 pt-5">
        <div className="space-y-1.5">
          <label htmlFor={nameId} className="text-[12.5px] font-medium text-fg-muted">
            Navn
          </label>
          <Input
            id={nameId}
            value={name}
            maxLength={data.name.max}
            disabled={busy}
            autoFocus={data.isNew}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            placeholder="Fx Noter til eksamen"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={commentId} className="text-[12.5px] font-medium text-fg-muted">
            Kommentar <span className="font-normal text-fg-subtle">(valgfri)</span>
          </label>
          <Textarea id={commentId} value={comment} disabled={busy} rows={3} onChange={(e) => setComment(e.target.value)} />
        </div>
        {data.placement && data.placement.options.length > 1 && (
          <div className="space-y-1.5">
            <label htmlFor={placeId} className="text-[12.5px] font-medium text-fg-muted">
              Placering
            </label>
            <Select id={placeId} value={placement} disabled={busy} onChange={(e) => setPlacement(e.target.value)} className="w-full">
              {data.placement.options.map((o) => (
                <option key={o.value} value={o.value} disabled={!!data.id && o.value === data.id}>
                  {o.label === '\\' ? 'Øverste mappe' : o.label.replace(/\\/g, ' / ')}
                </option>
              ))}
            </Select>
          </div>
        )}
        {data.isPublic.field && (
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
            <span>
              <span className="block text-[13.5px] font-medium text-fg">Offentlig</span>
              <span className="block text-[12.5px] text-fg-muted">Kan ses af anonyme brugere</span>
            </span>
            <Switch label="Offentlig" checked={isPublic} disabled={busy || data.isPublic.disabled} onChange={setPublic} />
          </label>
        )}
        {data.errors.map((e) => (
          <ErrorText key={e} error={e} />
        ))}
        <ErrorText error={action.error} />
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {data.remove && (
            <Button variant="ghost" className="text-danger hover:bg-danger-soft hover:text-danger" disabled={busy} onClick={remove}>
              <Trash2 /> Slet mappe
            </Button>
          )}
          <span className="flex-1" />
          <Button variant="primary" disabled={busy || !name.trim() || !data.save} onClick={save}>
            {busy ? <LoaderCircle className="animate-spin" /> : data.isNew ? <FolderPlus /> : <Save />}
            {data.isNew ? 'Opret mappe' : 'Gem'}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
