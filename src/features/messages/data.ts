// Data hooks for beskeder2.aspx. The list, an open thread and a new message are
// all the same Lectio page in different states, read by readMessages(); each
// gets its own cache entry (keyed like useLectioPage) so the list stays visible
// next to an open thread and useLectioAction updates the right one.
import { useLayoutEffect, useRef } from 'react';
import { cardPhoto } from '@/features/people/photos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LectioHttpError,
  NotLoggedInError,
  activate,
  extensionTransport,
  fixtureTransport,
  getPage,
  isFixtureMode,
  isLoginPage,
  parseDocument,
  postback,
  uploadDocument,
} from '@/lib/lectio/client';
import { useLectioPage, useSchoolId, type Loaded } from '@/lib/lectio/query';
import { pageUrl } from '@/lib/lectio/paths';
import { readMessages } from '@/lib/lectio/readers/messages.js';
import { NEW_ID, composePath, hasPhoto, listPath, parseDirectory, sourcesFromHtml, threadIdOf, threadPath } from './model';
import type { MessagesData, Recipient } from './types';

export const read = readMessages as unknown as (doc: Document) => MessagesData;
export const keyOf = (url: string) => ['lectio', url, read.name] as const;

export function useMessageList(folder: string | null) {
  return useLectioPage<MessagesData>(listPath(folder), read);
}

/** Every message list in the cache (any folder) – used to find the row a thread id came from. */
function cachedLists(client: ReturnType<typeof useQueryClient>, preferred?: string) {
  const all = client
    .getQueriesData<Loaded<MessagesData>>({ queryKey: ['lectio'] })
    .map(([, value]) => value)
    .filter((v): v is Loaded<MessagesData> => !!v?.data && Array.isArray((v.data as MessagesData).messages));
  return all.sort((a, b) => Number(b.url === preferred) - Number(a.url === preferred));
}

/**
 * Open a thread. When its row is in a loaded list we press the row's link
 * (Lectio's own postback, `$LB2$_MC_$_<id>`); otherwise – a deep link from the
 * home page or a notification – the thread's own address is fetched.
 */
export function useThread(id: string | null, listUrl: string) {
  const school = useSchoolId();
  const client = useQueryClient();
  const path = id && id !== NEW_ID ? threadPath(id) : null;
  return useLectioPage<MessagesData>(path, read, {
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: (count, error) => !(error instanceof NotLoggedInError) && count < 1,
    queryFn: async () => {
      const url = pageUrl(school, path!);
      for (const list of cachedLists(client, listUrl)) {
        const rows = list.data.messages || [];
        const row = rows.find((m, i) => threadIdOf(m, i) === id);
        if (!row?.open) continue;
        try {
          const doc = await activate(list.doc, row.open);
          const data = read(doc);
          if (data.thread) return { doc, data, url };
        } catch (error) {
          if (error instanceof NotLoggedInError) throw error;
        }
        break;
      }
      const doc = await getPage(url);
      const data = read(doc);
      if (!data.thread) throw new Error('Tråden kunne ikke åbnes. Den er måske slettet, eller du har ikke adgang til den.');
      return { doc, data, url };
    },
  });
}

/** GET a Lectio page and keep its raw HTML (parseDocument strips the scripts compose needs). */
async function fetchRaw(url: string) {
  const transport = isFixtureMode() ? fixtureTransport : extensionTransport;
  const res = await transport.request(url);
  if (res.status >= 400) throw new LectioHttpError(res.status);
  return res;
}

let knownSources: Array<{ kind: string; url: string }> = [];
export const recipientSources = () => knownSources;

/** A new message: Lectio's "nybesked" page (the same address its context cards use), else the list's "Ny besked". */
export function useCompose(active: boolean, to: string | null, listUrl: string) {
  const school = useSchoolId();
  const client = useQueryClient();
  const path = active ? composePath(to) : null;
  const retained = useRef<Loaded<MessagesData> | undefined>(undefined);
  const openedAt = useRef(Date.now());
  // Fetched afresh each time a composer opens (see ComposePane): the cached page holds the last
  // composer's subject, text and recipients, which must not end up in another draft.
  const page = useLectioPage<MessagesData>(path, read, {
    staleTime: Infinity,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const url = pageUrl(school, path!);
      // React may disconnect the query while the session is being checked.
      // Keep the composer's current postback page, including its recipients.
      if (retained.current?.url === url) return retained.current;
      const res = await fetchRaw(url);
      const doc = parseDocument(res.html, res.url);
      if (isLoginPage(res.url, doc)) throw new NotLoggedInError();
      const sources = sourcesFromHtml(res.html, res.url);
      if (sources.length) knownSources = sources;
      const data = read(doc);
      if (data.compose) return { doc, data, url };
      const list = cachedLists(client, listUrl).find((l) => l.data.actions?.compose);
      if (list) {
        const next = await activate(list.doc, list.data.actions!.compose);
        const nextData = read(next);
        if (nextData.compose) return { doc: next, data: nextData, url };
      }
      throw new Error('Lectio åbnede ikke en ny besked.');
    },
  });
  useLayoutEffect(() => {
    if (page.data && page.dataUpdatedAt >= openedAt.current && path) retained.current = page.data;
  }, [page.data, page.dataUpdatedAt, path]);
  return page;
}

/** The people, classes and groups a message can go to (Lectio's cached search lists). */
export function useDirectory(sources: Array<{ kind: string; url: string }>) {
  return useQuery({
    queryKey: ['lectio-recipients', sources.map((s) => s.url).join(' ')],
    enabled: sources.length > 0,
    staleTime: 30 * 60_000,
    retry: 1,
    queryFn: async (): Promise<Recipient[]> => {
      const results = await Promise.allSettled(sources.map(async (s) => parseDirectory((await fetchRaw(s.url)).html, s.kind)));
      const items = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      if (!items.length) throw new Error('Modtagerne kunne ikke hentes');
      return items;
    },
  });
}

/** A person's photo from their Lectio context card (null when they have none). */
export function usePhoto(id: string | undefined, known?: string | null) {
  const school = useSchoolId();
  const enabled = !known && hasPhoto(id);
  const { data } = useQuery({
    queryKey: ['lectio-photo', school, id],
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: () => cardPhoto(school, id!),
  });
  return known || (enabled ? data : null) || null;
}

export const fieldName = (el: Element | null | undefined) => el?.getAttribute('name') || '';

interface OutgoingMessage {
  subject?: string;
  body: string;
  noReply?: boolean;
  files: File[];
}

/** Keep intermediate forms out of the cache so a failed upload can be retried from the original form. */
export async function sendMessage(loaded: Loaded<MessagesData>, message: OutgoingMessage): Promise<Loaded<MessagesData>> {
  if (loaded.offline) throw new Error('Beskeden kan først sendes, når du er online.');
  let { doc, data } = loaded;
  const originalThread = data.thread;
  if (originalThread && !originalThread.reply) {
    doc = await activate(doc, originalThread.actions.reply);
    data = read(doc);
  }

  // Each file changes the view state and can change the field names in the writing row.
  const writingForm = () => {
    const form = originalThread ? data.thread?.reply : data.compose;
    if (!form) throw new Error('Lectio åbnede ikke beskedfeltet.');
    const fields: Record<string, string> = { [fieldName(form.body)]: message.body };
    if ('subject' in form) {
      fields[fieldName(form.subject)] = message.subject ?? '';
      if (message.noReply && form.noReply) fields[fieldName(form.noReply.input)] = 'on';
    } else if (originalThread && form.title && !form.title.value.trim() && fieldName(form.title)) {
      fields[fieldName(form.title)] = `Re: ${originalThread.subject}`;
    }
    return { form, fields };
  };

  let { form, fields } = writingForm();
  for (const file of message.files) {
    const { chooser, files } = form;
    if (!chooser) throw new Error('Lectio tillader ikke vedhæftninger i denne besked.');
    const serializedId = await uploadDocument(loaded.url, file);
    fields[chooser.field] = JSON.stringify({ serializedId });
    doc = await postback(doc, { target: chooser.target, argument: chooser.argument, fields });
    data = read(doc);
    ({ form, fields } = writingForm());
    if (form.files.length <= files.length) {
      throw new Error(data.compose?.errors.join(' ') || `Lectio kunne ikke vedhæfte ${file.name}. Beskeden blev ikke sendt.`);
    }
  }

  doc = await activate(doc, form.send, { fields });
  data = read(doc);
  if (data.compose) throw new Error(data.compose.errors.join(' ') || 'Lectio sendte ikke beskeden. Tjek felterne, eller skriv beskeden i Lectio.');
  if (originalThread) {
    const added = (data.thread?.messages.length ?? 0) > originalThread.messages.length;
    const reply = data.thread?.reply;
    if (!data.thread || (!added && (reply?.body.value.trim() || reply?.files.length))) {
      throw new Error('Lectio bekræftede ikke beskeden. Tjek tråden i Lectio, før du prøver igen.');
    }
  }
  return { doc, data, url: loaded.url };
}

export function useSendMessage(loaded: Loaded<MessagesData>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (message: OutgoingMessage) => sendMessage(loaded, message),
    onSuccess: (next) => client.setQueryData(keyOf(loaded.url), next),
  });
}
