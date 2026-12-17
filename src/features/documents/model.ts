// Dokumenter: shapes of the readers' output, the data hooks and the actions
// that need more than one Lectio request (upload, search, move).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getPage, postback, uploadDocument, isFixtureMode, extensionTransport, fixtureTransport, LectioHttpError, type PostbackTarget } from '@/lib/lectio/client';
import { useLectioPage, useSchoolId, type Loaded } from '@/lib/lectio/query';
import { documentPath, documentsPath, folderEditPath, newDocumentPath, newFolderPath, pageUrl } from '@/lib/lectio/paths';
import { readDocumentEdit, readDocumentFolder, readFolderEdit } from '@/lib/lectio/readers/documents.js';
import { fold, parseDirectory, sourcesFromHtml } from '@/features/messages/model';
import type { Recipient } from '@/features/messages/types';

export type FolderKind = 'newest' | 'own' | 'activities' | 'materials' | 'team' | 'folder';

export interface FolderNode {
  id: string;
  title: string;
  description: string;
  kind: FolderKind;
  selected: boolean;
  children: FolderNode[];
}

export interface Person {
  short: string;
  full: string;
  id: string | null;
  teacher: boolean;
}

export interface DocumentRow {
  /** Lectio's document id; null for files from lessons (they have no page of their own). */
  id: string | null;
  name: string;
  href: string;
  editHref: string | null;
  comment: string;
  changedBy: Person | null;
  date: Date | null;
  /** "ti 5/5 2. modul" for files in a hold's Aktiviteter. */
  lesson: string;
  size: string;
  /** Checkbox name, for moving the document (only in folders the student may change). */
  select: string | null;
}

export interface FolderData {
  id: string;
  title: string;
  description: string;
  tree: FolderNode[];
  columns: string[];
  documents: DocumentRow[];
  empty: string | null;
  canUpload: boolean;
  canCreateFolder: boolean;
  canEditFolder: boolean;
  move: (PostbackTarget & { field: string | null; options: Array<{ value: string; label: string }> }) | null;
  search: (PostbackTarget & { field: string | null; value: string; thisFolder: string | null }) | null;
}

export interface FolderOption {
  value: string;
  label: string;
  selected: boolean;
}
export interface FolderSelect {
  field: string | null;
  options: FolderOption[];
  value: string;
}

export interface Affiliation {
  id: string;
  name: string;
  kind: 'student' | 'teacher' | 'team' | 'user' | 'group' | 'other';
  canEdit: { field: string | null; checked: boolean; disabled: boolean };
  folder: FolderSelect | null;
  remove: PostbackTarget | null;
}

export interface DocumentData {
  id: string | null;
  isNew: boolean;
  folderId: string | null;
  file: { name: string; href: string | null } | null;
  size: string;
  created: string;
  changed: { date: Date | null; text: string; by: string } | null;
  editable: boolean;
  comment: { field: string | null; value: string };
  isPublic: { field: string | null; checked: boolean; disabled: boolean };
  chooser: { field: string; target: string; argument: string } | null;
  affiliations: Affiliation[];
  add: { input: string | null; id: string | null; target: string | null } | null;
  save: PostbackTarget | null;
  apply: PostbackTarget | null;
  remove: PostbackTarget | null;
  back: string | null;
  errors: string[];
}

export interface FolderEditData {
  id: string | null;
  parentId: string | null;
  isNew: boolean;
  title: string;
  name: { field: string | null; value: string; max: number };
  comment: { field: string | null; value: string };
  isPublic: { field: string | null; checked: boolean; disabled: boolean };
  placement: FolderSelect | null;
  save: PostbackTarget | null;
  remove: PostbackTarget | null;
  back: string | null;
  errors: string[];
}

export const readFolder = readDocumentFolder as (doc: Document) => FolderData;
export const readDocument = readDocumentEdit as (doc: Document) => DocumentData;
export const readFolderForm = readFolderEdit as (doc: Document) => FolderEditData;

// ---------------------------------------------------------------- tree

/** Every folder in the tree, depth first, with its path of titles. */
export function flatten(tree: FolderNode[], parents: FolderNode[] = []): Array<{ node: FolderNode; path: FolderNode[] }> {
  return tree.flatMap((node) => [{ node, path: [...parents, node] }, ...flatten(node.children, [...parents, node])]);
}

/** The folders from the top down to `id` (empty when it is not in the tree). */
export function pathTo(tree: FolderNode[], id: string): FolderNode[] {
  return flatten(tree).find((f) => f.node.id === id)?.path ?? [];
}

/** Ids of the folders that must be open for `id` to be visible. */
export function openFor(tree: FolderNode[], id: string): Set<string> {
  return new Set(pathTo(tree, id).slice(0, -1).map((n) => n.id));
}

/** The folder Lectio opens on (its tree marks one; else "Egne dokumenter"). */
export function defaultFolder(tree: FolderNode[]): FolderNode | null {
  const all = flatten(tree).map((f) => f.node);
  return all.find((n) => n.kind === 'own') ?? all.find((n) => n.selected) ?? all[0] ?? null;
}

/** Folders in the tree whose name matches (all words), for jumping to one. */
export function findFolders(tree: FolderNode[], query: string, limit = 8) {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  return flatten(tree)
    .filter(({ path }) => {
      const hay = fold(path.map((n) => n.title).join(' '));
      return words.every((w) => hay.includes(w));
    })
    .slice(0, limit);
}

// ---------------------------------------------------------------- documents

export type SortKey = 'name' | 'date' | 'size' | 'changedBy';

/** Lectio's "598,9 KB" → bytes. */
export function sizeBytes(size: string): number {
  const m = size.match(/(\d+(?:[.,]\d+)?)\s*([KMGT]?)B/i);
  if (!m) return 0;
  const units: Record<string, number> = { '': 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 };
  return parseFloat(m[1].replace(',', '.')) * units[m[2].toUpperCase()];
}

export function sortDocuments(docs: DocumentRow[], key: SortKey, desc: boolean): DocumentRow[] {
  const dir = desc ? -1 : 1;
  const by = (a: DocumentRow, b: DocumentRow): number => {
    switch (key) {
      case 'date':
        // Lesson files ("ti 5/5 2. modul") carry no year; Lectio lists them newest first.
        return a.date && b.date ? a.date.getTime() - b.date.getTime() : a.date ? 1 : b.date ? -1 : 0;
      case 'size':
        return sizeBytes(a.size) - sizeBytes(b.size);
      case 'changedBy':
        return (a.changedBy?.full ?? '').localeCompare(b.changedBy?.full ?? '', 'da');
      default:
        return a.name.localeCompare(b.name, 'da', { numeric: true });
    }
  };
  const lectioOrder = key === 'date' ? -dir : 1;
  return docs
    .map((d, i) => ({ d, i }))
    .sort((a, b) => by(a.d, b.d) * dir || (a.i - b.i) * lectioOrder)
    .map((x) => x.d);
}

export function filterDocuments(docs: DocumentRow[], query: string): DocumentRow[] {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return docs;
  return docs.filter((d) => {
    const hay = fold([d.name, d.comment, d.changedBy?.full, d.lesson].filter(Boolean).join(' '));
    return words.every((w) => hay.includes(w));
  });
}

export type DocKind = 'pdf' | 'word' | 'slides' | 'sheet' | 'image' | 'video' | 'audio' | 'archive' | 'code' | 'text' | 'link' | 'other';

const KINDS: Array<[RegExp, DocKind]> = [
  [/^pdf$/, 'pdf'],
  [/^(docx?|odt|rtf|pages)$/, 'word'],
  [/^(pptx?|odp|key)$/, 'slides'],
  [/^(xlsx?|ods|csv|numbers)$/, 'sheet'],
  [/^(jpe?g|png|gif|webp|avif|bmp|svg|heic|tiff?)$/, 'image'],
  [/^(mp4|m4v|mov|webm|avi|mkv)$/, 'video'],
  [/^(mp3|m4a|aac|wav|ogg|oga|flac)$/, 'audio'],
  [/^(zip|rar|7z|tar|gz)$/, 'archive'],
  [/^(js|ts|java|py|html?|css|json|xml|sql|c|cpp|cs|kt|swift|ipynb)$/, 'code'],
  [/^(txt|md|log)$/, 'text'],
  [/^(url|webloc)$/, 'link'],
];

/** What a document is, from its name (Lectio has no types; lesson files may be cut short with "..."). */
export function docKind(name: string): DocKind {
  const ext = name.replace(/\.{3}$|…$/, '').match(/\.([a-z0-9]+)\s*$/i)?.[1]?.toLowerCase() || '';
  return KINDS.find(([re]) => re.test(ext))?.[1] ?? 'other';
}

// ---------------------------------------------------------------- hooks

/** One folder of the overview (Lectio's own last folder when `id` is null). */
export function useFolder(id: string | null) {
  return useLectioPage(documentsPath(id), readFolder, { placeholderData: keepPreviousData });
}

export function useDocument(id: string | null, folderId: string | null) {
  return useLectioPage(id ? documentPath(id, folderId) : folderId ? newDocumentPath(folderId) : null, readDocument, {
    // The page is a form: never refetch it behind the student's back, or what they've changed is reset.
    // (It is read again after each action and save.) A new document lives in Lectio's session until it is saved.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retainForm: true,
    ...(id ? {} : { gcTime: 0 }),
  });
}

export function useFolderForm(id: string | null, parentId: string | null) {
  return useLectioPage(id ? folderEditPath(id) : parentId ? newFolderPath(parentId) : null, readFolderForm, {
    retainForm: true,
    ...(id ? {} : { staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false }),
  });
}

const isDocumentsPage = (url: unknown) => typeof url === 'string' && /\/(dokumentoversigt|dokumentrediger|dokumentfolderrediger)\.aspx/i.test(url);

/** After a change: every loaded folder and document page is read again. */
export function useRefreshDocuments() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'lectio' && isDocumentsPage(q.queryKey[1]) });
}

/**
 * Lectio remembers the open folder in the session, and its buttons act on that
 * folder. Load the folder again right before an action, so a folder opened in
 * another tab (or later in the app) doesn't receive it.
 */
async function freshFolder(school: string, folderId: string) {
  const doc = await getPage(pageUrl(school, documentsPath(folderId)));
  return { doc, data: readFolder(doc) };
}

/** Lectio's search: in the open folder, or in all of the student's documents. */
export function useDocumentSearch(folderId: string | null) {
  const school = useSchoolId();
  return useMutation({
    mutationFn: async ({ query, everywhere }: { query: string; everywhere: boolean }) => {
      if (!folderId) throw new Error('Ingen mappe er åben');
      const { doc, data } = await freshFolder(school, folderId);
      if (!data.search?.field) throw new Error('Lectio har ingen søgning på siden');
      const fields: Array<[string, string]> = [[data.search.field, query]];
      const omit: string[] = [];
      if (data.search.thisFolder) (everywhere ? omit.push(data.search.thisFolder) : fields.push([data.search.thisFolder, 'on']));
      const result = await postback(doc, { target: data.search.target, argument: data.search.argument, fields, omit });
      return readFolder(result);
    },
  });
}

/** Move documents (by their checkbox names) to another folder with Lectio's "Flyt". */
export function useMoveDocuments(loaded: Loaded<FolderData> | undefined) {
  const school = useSchoolId();
  const client = useQueryClient();
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: async ({ ids, to }: { ids: string[]; to: string }) => {
      if (!loaded) throw new Error('Siden er ikke indlæst endnu');
      const { doc, data } = await freshFolder(school, loaded.data.id);
      if (!data.move?.field) throw new Error('Dokumenterne kan ikke flyttes fra denne mappe');
      const names = data.documents.filter((d) => d.id && ids.includes(d.id) && d.select).map((d) => [d.select!, 'on'] as [string, string]);
      if (!names.length) throw new Error('Dokumenterne findes ikke længere i mappen');
      const result = await postback(doc, { target: data.move.target, argument: data.move.argument, fields: [...names, [data.move.field, to]] });
      return { doc: result, data: readFolder(result), url: loaded.url } satisfies Loaded<FolderData>;
    },
    onSuccess: (next) => {
      client.setQueryData(['lectio', loaded!.url, readFolder.name], next);
      refresh();
    },
  });
}

/** Lectio's message for a page that didn't save (its validators), or a general one. */
function notSaved(doc: Document, what: string): Error {
  let message = '';
  try {
    message = readDocument(doc).errors[0] || '';
  } catch {
    try {
      message = readFolderForm(doc).errors[0] || '';
    } catch {
      /* neither page */
    }
  }
  return new Error(message || `Lectio gemte ikke ${what}.`);
}

/** True when Lectio closed the page after "Gem" or "Slet" (it goes back to `prevurl`). */
export const landedOnOverview = (doc: Document) => !/\/(dokumentrediger|dokumentfolderrediger)\.aspx/i.test(new URL(doc.URL).pathname);

/**
 * Lectio's "Ny fil": open a new document in the folder, hand it the uploaded
 * file through the document chooser and save it with the comment.
 */
export async function uploadToFolder(school: string, folderId: string, file: File, options: { comment?: string; isPublic?: boolean } = {}): Promise<void> {
  const url = pageUrl(school, newDocumentPath(folderId));
  let doc = await getPage(url);
  let data = readDocument(doc);
  if (!data.chooser) throw new Error('Der kan ikke lægges dokumenter i denne mappe');
  const serializedId = await uploadDocument(url, file);
  doc = await postback(doc, { target: data.chooser.target, argument: data.chooser.argument, fields: { [data.chooser.field]: JSON.stringify({ serializedId }) } });
  data = readDocument(doc);
  if (!data.save) throw new Error('Lectio tog ikke imod filen');
  const fields: Array<[string, string]> = [];
  if (data.comment.field && options.comment) fields.push([data.comment.field, options.comment]);
  if (data.isPublic.field && options.isPublic) fields.push([data.isPublic.field, 'on']);
  const saved = await postback(doc, { ...data.save, fields, omit: data.isPublic.field && !options.isPublic ? [data.isPublic.field] : [] });
  if (isFixtureMode()) return;
  if (!landedOnOverview(saved)) throw notSaved(saved, file.name);
}

/**
 * The form values the student has changed on a document page. Every postback
 * (add/remove a person, choose a file, save) sends them, so nothing typed is lost.
 */
export interface DocumentForm {
  comment: string;
  isPublic: boolean;
  canEdit: Record<string, boolean>;
  folders: Record<string, string>;
}

export function initialForm(data: DocumentData): DocumentForm {
  return {
    comment: data.comment.value,
    isPublic: data.isPublic.checked,
    canEdit: Object.fromEntries(data.affiliations.filter((a) => a.canEdit.field).map((a) => [a.canEdit.field!, a.canEdit.checked])),
    folders: Object.fromEntries(data.affiliations.filter((a) => a.folder?.field).map((a) => [a.folder!.field!, a.folder!.value])),
  };
}

/** Postback fields and omissions for the form (unchecked boxes are left out, as the browser does). */
export function formFields(data: DocumentData, form: DocumentForm): { fields: Array<[string, string]>; omit: string[] } {
  const fields: Array<[string, string]> = [];
  const omit: string[] = [];
  if (data.comment.field && data.editable) fields.push([data.comment.field, form.comment]);
  if (data.isPublic.field && !data.isPublic.disabled) (form.isPublic ? fields.push([data.isPublic.field, 'on']) : omit.push(data.isPublic.field));
  for (const a of data.affiliations) {
    const box = a.canEdit.field;
    if (box && !a.canEdit.disabled && box in form.canEdit) (form.canEdit[box] ? fields.push([box, 'on']) : omit.push(box));
    const select = a.folder?.field;
    if (select && select in form.folders) fields.push([select, form.folders[select]]);
  }
  return { fields, omit };
}

/**
 * An action on a document or folder page. When Lectio stays on the page the
 * result replaces it; when it closes the page (saved or deleted) every
 * Dokumenter page is refreshed and `closed` is true.
 */
export function usePageAction<T>(loaded: Loaded<T> | undefined, read: (doc: Document) => T) {
  const client = useQueryClient();
  const refresh = useRefreshDocuments();
  return useMutation({
    mutationFn: async (options: PostbackTarget & { fields?: Array<[string, string]>; omit?: string[]; expectClose?: boolean; what?: string }) => {
      if (!loaded) throw new Error('Siden er ikke indlæst endnu');
      if (loaded.offline) throw new Error('Lectio kan ikke nås lige nu, så siden er en gemt kopi. Prøv igen, når du er online.');
      const { expectClose, what, ...postOptions } = options;
      const doc = await postback(loaded.doc, postOptions);
      if (landedOnOverview(doc) || (isFixtureMode() && expectClose)) {
        if (!expectClose) throw new Error('Lectio lukkede siden uventet.');
        return { closed: true as const, folderId: new URL(doc.URL).searchParams.get('folderid') };
      }
      if (expectClose) throw notSaved(doc, what || 'ændringerne');
      const next = { doc, data: read(doc), url: loaded.url } satisfies Loaded<T>;
      client.setQueryData(['lectio', loaded.url, read.name], next);
      return { closed: false as const, folderId: null };
    },
    onSuccess: (result) => {
      if (result.closed) refresh();
    },
  });
}

// ---------------------------------------------------------------- sharing

/**
 * The people, classes and groups a document can be shared with. Lectio lists
 * them in cached search lists that a document page registers in a script
 * (parseDocument drops scripts, so the page is read raw here).
 */
export function useShareDirectory(enabled: boolean, pagePath: string | null) {
  const school = useSchoolId();
  return useQuery({
    queryKey: ['lectio-doc-directory', school],
    enabled: enabled && !!pagePath,
    staleTime: 30 * 60_000,
    retry: 1,
    queryFn: async (): Promise<Recipient[]> => {
      const transport = isFixtureMode() ? fixtureTransport : extensionTransport;
      const page = await transport.request(pageUrl(school, pagePath!));
      if (page.status >= 400) throw new LectioHttpError(page.status);
      const sources = sourcesFromHtml(page.html, page.url).filter((s) => s.kind !== 'favorites');
      if (!sources.length) throw new Error('Lectio viste ikke, hvem dokumentet kan deles med');
      const lists = await Promise.allSettled(
        sources.map(async (s) => {
          const res = await transport.request(s.url);
          return parseDirectory(res.html, s.kind);
        }),
      );
      const items = lists.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      if (!items.length) throw new Error('Listen over elever, lærere og hold kunne ikke hentes');
      return items;
    },
  });
}
