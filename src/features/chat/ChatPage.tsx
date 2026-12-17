// Assistent: a conversation with ChatGPT (or a model from the student's own
// API key) that reads the student's Lectio through the tools in lib/agent. Answers run in jobs.ts, so they keep going while the
// student uses the rest of the app.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  ArrowUp, ArrowUpRight, BookOpenText, CalendarDays, CircleAlert, ClipboardList, FileText, GraduationCap, History, ImagePlus, KeyRound, LoaderCircle, Mail, MessagesSquare, RotateCcw, Sparkles, Square, SquarePen, Trash2, UserX, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/cn';
import { usePageBar } from '@/components/ui/page';
import { isMobile } from '@/lib/platform';
import { fillHeight, keyboardStyle, useKeyboardInset } from '@/components/use-keyboard-inset';
import { useSettings } from '@/lib/settings';
import { bookRoute } from '@/lib/ibog/links';
import { schoolRoot, PATHS } from '@/lib/lectio/paths';
import { useLectioPage } from '@/lib/lectio/query';
import { readMe } from '@/lib/lectio/readers/thread.js';
import { send } from '@/lib/sync/hooks';
import {
  EFFORTS, USAGE_URL, chatReady, deleteConversation, modelOf, saveAccount, type AssistantTurn, type ChatAccount, type Conversation, type Part,
} from '@/lib/agent/account';
import { supportsEffort } from '@/lib/agent/completions';
import { Markdown } from './Markdown';
import { connectChatGPT, useChatAccount, useConversations } from './hooks';
import { ask, forget, retryAnswer, stop, useJobs, type Context } from './jobs';
import { MAX_IMAGES, imageFiles, readImages, type Attachment } from './images';
import { ImageViewer, useSavedImage, type ViewerImage } from './ImageViewer';

const SUGGESTIONS = [
  'Hvad har jeg i morgen?',
  'Hvilke opgaver skal jeg aflevere de næste to uger?',
  'Hvordan ser mit fravær ud?',
  'Opsummér opgavebeskrivelsen til min næste aflevering',
  'Hvilke iBøger har jeg?',
  'Hvad skal jeg læse til næste modul?',
];
const MODELS_TTL = 6 * 60 * 60 * 1000;

const listDate = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short' });
const listTime = new Intl.DateTimeFormat('da-DK', { hour: '2-digit', minute: '2-digit' });
const whenLabel = (time: number) => (new Date(time).toDateString() === new Date().toDateString() ? listTime.format(time).replace('.', ':') : listDate.format(time));

const TOOL_ICONS: Record<string, typeof FileText> = {
  get_schedule: CalendarDays, get_lesson: CalendarDays, list_assignments: ClipboardList, get_assignment: ClipboardList,
  list_messages: Mail, read_message: Mail, get_grades: GraduationCap, get_absence: UserX, read_document: FileText,
};

// ------------------------------------------------------------------ sign-in

function PendingSignIn() {
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  return (
    <div className="mt-4 w-full max-w-md space-y-2 text-left">
      <p className="text-[12.5px] text-fg-muted">
        {isMobile
          ? 'Log ind på siden, der åbnede. Hvis den ender på en side, der ikke kan vises (127.0.0.1), så kopiér adressen herind:'
          : 'Log ind i fanen, der åbnede. Hvis den ender på en side, der ikke kan vises (127.0.0.1), så kopiér adressen herind:'}
      </p>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const result = await send({ type: 'chat:callback', url: value });
          setMessage(result?.ok ? '' : result?.message || 'Det virkede ikke.');
        }}
      >
        <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="http://127.0.0.1:…/auth/callback?code=…" className="font-mono text-[12px]" aria-label="Login-adresse" />
        <Button type="submit" disabled={!value.trim()}>Fortsæt</Button>
      </form>
      <div className="flex items-center justify-between">
        {message ? <p className="text-[12.5px] text-danger" role="alert">{message}</p> : <span />}
        <Button size="sm" variant="ghost" onClick={() => send({ type: 'chat:cancel' })}>Annullér</Button>
      </div>
    </div>
  );
}

/** Own-key mode without a saved key: the key is entered under Indstillinger. */
function KeySetup() {
  const navigate = useNavigate();
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-16 text-center mobile:py-10">
      <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-fg">
        <KeyRound className="size-6" />
      </div>
      <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Tilføj din API-nøgle</h2>
      <p className="mt-2 text-[14px] text-fg-muted">
        Assistenten skal bruge en API-nøgle fra en AI-udbyder (fx OpenAI, OpenRouter eller Google Gemini), før den kan svare. Du tilføjer den under Indstillinger.
      </p>
      <Button className="mt-6" size="lg" variant="primary" onClick={() => navigate('/settings?vis=assistent')}>
        Gå til Indstillinger
      </Button>
      <Button className="mt-2" variant="ghost" onClick={() => saveAccount({ mode: 'chatgpt' })}>
        Brug ChatGPT-login i stedet
      </Button>
    </div>
  );
}

function SignIn({ account }: { account: ChatAccount }) {
  const navigate = useNavigate();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const planOnly = account.connected && !account.planEnabled;
  const start = async () => {
    setBusy(true);
    setNotice(await connectChatGPT(planOnly));
    setBusy(false);
  };
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-16 text-center mobile:py-10">
      <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-fg">
        <MessagesSquare className="size-6" />
      </div>
      <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{planOnly ? 'Giv adgang til din ChatGPT-plan' : 'Spørg om din Lectio'}</h2>
      <p className="mt-2 text-[14px] text-fg-muted">
        {planOnly
          ? `Du er logget ind som ${account.email || 'din ChatGPT-konto'}, men Lectiomizer har ikke lov til at bruge din ChatGPT-plan. Uden den kan assistenten ikke svare.`
          : 'Assistenten kan læse dit skema, dine opgaver og opgavebeskrivelser, lektioner, beskeder, karakterer og fravær, når du spørger, og svarer med din egen ChatGPT-plan. Det kræver et betalt ChatGPT-abonnement (fx Plus).'}
      </p>
      {account.pending ? (
        <>
          <Button className="mt-6" size="lg" disabled>
            <LoaderCircle className="animate-spin" /> Venter på ChatGPT…
          </Button>
          <PendingSignIn />
        </>
      ) : (
        <Button className="mt-6" size="lg" variant="primary" onClick={start} disabled={busy}>
          {planOnly ? 'Tillad brug af din ChatGPT-plan' : 'Fortsæt med ChatGPT'}
        </Button>
      )}
      {(notice || account.message) && <p className="mt-3 text-[13px] text-danger" role="alert">{notice || account.message}</p>}
      {!account.pending && !planOnly && (
        <Button
          className="mt-2"
          variant="ghost"
          onClick={async () => {
            await saveAccount({ mode: 'key' });
            navigate('/settings?vis=assistent');
          }}
        >
          Eller brug din egen API-nøgle
        </Button>
      )}
      <p className="mt-6 text-[12px] text-fg-subtle">
        Når du spørger eller beder om en opsummering, kan Assistenten sende indhold fra Lectio og dine iBøger til OpenAI. Assistenten kan kun læse – den kan ikke aflevere, sende eller ændre noget. Samtaler gemmes kun {isMobile ? 'på din telefon' : 'i din browser'}, uden indholdet af de sider og dokumenter, der blev læst.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ turns

function ToolLine({ part }: { part: Extract<Part, { type: 'tool' }> }) {
  const Icon = TOOL_ICONS[part.name] || BookOpenText;
  const running = part.status === 'running';
  const route = part.href && bookRoute(part.href);
  const label = part.href && !running ? <a href={route ? `#${route}` : part.href} target={route ? undefined : '_blank'} rel="noreferrer" className="hover:underline">{part.label}</a> : <span>{part.label}</span>;
  return (
    <p className={cn('flex items-center gap-2 text-[12.5px] mobile:py-0.5 mobile:text-[13.5px]', part.status === 'error' ? 'text-danger' : 'text-fg-subtle')}>
      {running ? <LoaderCircle className="size-3.5 shrink-0 animate-spin" /> : <Icon className="size-3.5 shrink-0" />}
      <span className="min-w-0 truncate">{label}</span>
    </p>
  );
}

function Assistant({ turn, base, status, onRetry, usage = true }: { turn: AssistantTurn; base: string; status?: string; onRetry?: () => void; usage?: boolean }) {
  const tools = turn.parts.filter((p) => p.type === 'tool');
  return (
    <div className="space-y-2">
      {tools.length > 0 && (
        <div className="space-y-1 rounded-lg border border-border bg-surface-2/50 px-3 py-2">
          {turn.parts.map((p, i) => (p.type === 'tool' ? <ToolLine key={i} part={p} /> : null))}
        </div>
      )}
      {turn.parts.map((p, i) =>
        p.type === 'notice' ? (
          <p key={i} className="text-[13px] text-fg-subtle italic">{p.text}</p>
        ) : p.type === 'text' && p.text ? (
          <Markdown key={i} text={p.text} base={base} className={cn('mobile:text-[15.5px]', p.phase === 'commentary' && 'text-fg-muted')} />
        ) : null,
      )}
      {status && (
        <p className="flex items-center gap-2 text-[13px] text-fg-subtle">
          <LoaderCircle className="size-3.5 animate-spin" /> {status}
        </p>
      )}
      {turn.stopped && <p className="text-[13px] text-fg-subtle italic">Stoppet.</p>}
      {turn.error && (
        <div className="flex flex-wrap items-start gap-3 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2.5 text-[13.5px]" role="alert">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" />
          <div className="min-w-0 flex-1 mobile:basis-52">
            {turn.error}
            {turn.errorInfo && <div className="mt-0.5 font-mono text-[11.5px] text-fg-subtle">{turn.errorInfo}</div>}
          </div>
          {turn.limit && usage && (
            <Button size="sm" asChild>
              <a href={USAGE_URL} target="_blank" rel="noreferrer">Forbrug <ArrowUpRight /></a>
            </Button>
          )}
          {onRetry && (
            <Button size="sm" onClick={onRetry}>
              <RotateCcw /> Prøv igen
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** An image in a sent message: the saved big copy, or its preview while that loads (or once it's pruned). */
function SentImage({ thumb, saved, single }: { thumb: string; saved?: string; single: boolean }) {
  const src = useSavedImage(saved) || thumb;
  // One image keeps its shape, like a photo in a chat; several sit side by side as squares.
  return <img src={src} alt="" className={cn('rounded-xl border border-border', single ? 'block max-h-64 w-auto max-w-[min(20rem,70vw)] object-contain' : 'block size-28 object-cover mobile:size-24')} />;
}

// ------------------------------------------------------------------ page

export function Composer({ onSend, onStop, onNotice, running, disabled, canAttach = true }: { onSend: (text: string, images: Attachment[]) => Promise<boolean>; onStop: () => void; onNotice: (message: string) => void; running: boolean; disabled?: boolean; canAttach?: boolean }) {
  const [draft, setDraft] = useState('');
  const [images, setImages] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  const sending = useRef(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(220, el.scrollHeight) + 'px';
  }, [draft]);
  const add = async (files: File[]) => {
    if (!files.length) return;
    if (!canAttach) return onNotice('Den valgte model kan ikke se billeder. Vælg en anden model for at vedhæfte billeder.');
    const room = MAX_IMAGES - images.length;
    if (room <= 0) return onNotice(`Du kan højst vedhæfte ${MAX_IMAGES} billeder.`);
    const batch = files.slice(0, room);
    setReading((n) => n + batch.length);
    const read = await readImages(batch);
    setReading((n) => n - batch.length);
    const added = read.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    const failed = read.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    setImages((current) => [...current, ...added].slice(0, MAX_IMAGES));
    onNotice(failed ? failed.reason?.message || 'Billedet kunne ikke åbnes.' : files.length > room ? `Du kan højst vedhæfte ${MAX_IMAGES} billeder.` : '');
  };
  const submit = async () => {
    const text = draft.trim();
    if ((!text && !images.length) || running || reading || sending.current) return;
    sending.current = true;
    try {
      if (await onSend(text, images)) {
        // Keep anything typed or attached while the previous draft was saving.
        setDraft(current => current === draft ? '' : current);
        setImages(current => current.filter(image => !images.includes(image)));
      }
    } finally {
      sending.current = false;
    }
  };
  return (
    <form
      className={cn('rounded-2xl border border-border bg-surface p-2 shadow-card focus-within:border-border-strong', dragging && 'border-accent')}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onDragOver={(e) => {
        if (disabled || ![...e.dataTransfer.types].includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        setDragging(false);
        if (disabled) return;
        const files = imageFiles(e.dataTransfer.files);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        if (files.length) add(files);
        else onNotice('Du kan kun vedhæfte billeder.');
      }}
    >
      {images.length > 0 && (
        <div className="flex gap-2 overflow-x-auto px-1 pt-1 pb-2">
          {images.map((image, i) => (
            <div key={i} className="relative shrink-0">
              <button type="button" onClick={() => setViewing(i)} aria-label={`Vis billede ${i + 1} stort`} title="Vis stort" className="block cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <img src={image.view} alt="" className="size-16 rounded-lg border border-border object-cover" />
              </button>
              <button
                type="button"
                onClick={() => setImages((current) => current.filter((_, j) => j !== i))}
                aria-label={`Fjern billede ${i + 1}`}
                title="Fjern"
                className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border border-border bg-surface text-fg-muted shadow-card hover:text-fg mobile:size-7"
              >
                <X className="size-3 mobile:size-4" />
              </button>
            </div>
          ))}
        </div>
      )}
      <ImageViewer images={images.map((i) => ({ thumb: i.thumb, full: i.view }))} index={viewing !== null && viewing < images.length ? viewing : null} onIndexChange={setViewing} />
      <div className="flex items-end gap-2">
        <input
          ref={picker}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            add(imageFiles(e.currentTarget.files));
            e.currentTarget.value = '';
          }}
        />
        {canAttach && (
          <Button type="button" size="icon" variant="ghost" disabled={disabled} onClick={() => picker.current?.click()} aria-label="Vedhæft billede" title="Vedhæft billede">
            <ImagePlus />
          </Button>
        )}
        <Textarea
          ref={ref}
          rows={1}
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => {
            const files = imageFiles(e.clipboardData.items);
            if (!files.length) return;
            e.preventDefault();
            add(files);
          }}
          onKeyDown={(e) => {
            // On a phone Return makes a new line (there is no Shift+Return); the button sends.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !isMobile) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={isMobile ? 'Spørg om din Lectio …' : 'Spørg om skema, opgaver, beskeder, karakterer …'}
          aria-label="Dit spørgsmål"
          enterKeyHint={isMobile ? 'enter' : undefined}
          className="max-h-[220px] min-h-0 flex-1 resize-none border-0 bg-transparent px-1 py-1.5 shadow-none focus-visible:ring-0 mobile:max-h-[30dvh] mobile:py-2.5 mobile:focus:ring-0"
        />
        {running ? (
          <Button type="button" size="icon" variant="secondary" onClick={onStop} aria-label="Stop svaret" title="Stop">
            <Square className="fill-current" />
          </Button>
        ) : (
          <Button type="submit" size="icon" variant="primary" disabled={(!draft.trim() && !images.length) || reading > 0 || disabled} aria-label="Send" title="Send (Enter)">
            <ArrowUp />
          </Button>
        )}
      </div>
    </form>
  );
}

function ConversationList({ conversations, current, running, onOpen, onDelete }: { conversations: Conversation[]; current: string | null; running: Set<string>; onOpen: (id: string | null) => void; onDelete: (id: string) => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <Button className="w-full justify-start" onClick={() => onOpen(null)}>
          <SquarePen /> Ny samtale
        </Button>
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {!conversations.length && <p className="px-2 py-4 text-[12.5px] text-fg-subtle">Ingen samtaler endnu.</p>}
        {conversations.map((c) => (
          <div key={c.id} className={cn('group flex items-center rounded-lg', c.id === current ? 'bg-surface shadow-card ring-1 ring-border' : 'hover:bg-surface-3/60')}>
            <button type="button" onClick={() => onOpen(c.id)} className="min-w-0 flex-1 px-2.5 py-2 text-left mobile:py-2.5">
              <div className="flex items-center gap-1.5 truncate text-[13px] font-medium mobile:text-[15px]">
                {running.has(c.id) && <LoaderCircle className="size-3 shrink-0 animate-spin text-accent" />}
                <span className="truncate">{c.title}</span>
              </div>
              <div className="text-[11.5px] text-fg-subtle mobile:text-[12.5px]">{whenLabel(c.updated)}</div>
            </button>
            <Button size="icon-sm" variant="ghost" className="mr-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 mobile:opacity-100" aria-label={`Slet ${c.title}`} onClick={() => onDelete(c.id)}>
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Own key: a model from the provider's list, or one the student types (some providers don't list theirs). */
function KeyModelInput({ account }: { account: ChatAccount }) {
  const current = modelOf(account)?.slug || '';
  const [draft, setDraft] = useState(current);
  useEffect(() => setDraft(current), [current]);
  const commit = () => {
    if (draft.trim() !== current) saveAccount({ keyModel: draft.trim() });
  };
  return (
    <>
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        list="lx-key-models"
        placeholder="Model, fx gpt-4.1-mini"
        aria-label="Model"
        className="h-8 w-44 text-[12.5px] sm:w-56 mobile:h-11 mobile:w-40 mobile:text-base mobile:fold:w-56"
      />
      <datalist id="lx-key-models">
        {account.keyModels.map((m) => (
          <option key={m.slug} value={m.slug}>{m.name !== m.slug ? m.name : undefined}</option>
        ))}
      </datalist>
    </>
  );
}

function ModelPicker({ account }: { account: ChatAccount }) {
  const model = modelOf(account);
  const key = account.mode === 'key';
  return (
    <div className="flex min-w-0 items-center gap-2">
      {key ? (
        <KeyModelInput account={account} />
      ) : (
        <Select value={model?.slug || ''} onChange={(e) => saveAccount({ model: e.target.value })} aria-label="Model" className="h-8 min-w-0 text-[12.5px] mobile:h-11">
          {account.models.map((m) => (
            <option key={m.slug} value={m.slug}>{m.name}</option>
          ))}
        </Select>
      )}
      {/* Other providers may reject reasoning_effort, so it's only offered where it's known to work. */}
      {(!key || supportsEffort(account.keyBaseUrl, model?.slug || '')) && (
        <Select value={account.effort} onChange={(e) => saveAccount({ effort: e.target.value as ChatAccount['effort'] })} aria-label="Tænketid" className="h-8 min-w-0 text-[12.5px] mobile:h-11">
          {EFFORTS.map((e) => (
            <option key={e.value} value={e.value}>{e.label}</option>
          ))}
        </Select>
      )}
    </div>
  );
}

function Empty({ onPick, children }: { onPick: (q: string) => void; children?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center mobile:px-4 mobile:py-6">
      <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-fg">
        <Sparkles className="size-5" />
      </div>
      <h2 className="text-[18px] font-semibold tracking-[-0.02em]">Hvad vil du vide?</h2>
      <p className="mt-1 max-w-md text-[13.5px] text-fg-muted">Assistenten kan slå op i Lectio og dine iBøger. Spørg fx om lektierne, eller få forklaret et afsnit i en bog.</p>
      <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-2 mobile:grid-cols-1 mobile:md:grid-cols-2">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" onClick={() => onPick(s)} className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left text-[13px] shadow-card transition-colors hover:border-border-strong hover:bg-surface-2 mobile:py-3.5 mobile:text-[14.5px] mobile:active:bg-surface-2">
            {s}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

export default function ChatPage() {
  const { settings } = useSettings();
  const school = settings.school!;
  const account = useChatAccount();
  const conversations = useConversations();
  const jobs = useJobs();
  const params = useParams();
  const navigate = useNavigate();
  const [newId, setNewId] = useState(() => crypto.randomUUID());
  const currentId = params.id || null;
  const id = currentId || newId;
  const conversation = conversations.find((c) => c.id === id) || null;
  const job = jobs.get(id);
  const [notice, setNotice] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewing, setViewing] = useState<{ images: ViewerImage[]; index: number } | null>(null);
  // ChatPage stays mounted between conversations; an open image belongs to the one it was opened in.
  useEffect(() => setViewing(null), [id]);
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const base = schoolRoot(school.id);
  const me = useLectioPage(PATHS.home, readMe as (doc: Document) => { name: string }, { staleTime: 10 * 60_000 });
  const model = modelOf(account);
  const ready = chatReady(account);
  const byKey = account.mode === 'key';
  const message = byKey ? account.keyMessage : account.message;
  const keyboard = useKeyboardInset();
  // The phone app's top bar shows the conversation's title (a no-op in the extension). The chat
  // fills the screen, so where there is no top bar (iOS) it gets no title row above it either.
  usePageBar({ title: conversation?.title, heading: false });

  // Plans and providers change; keep the model list fresh.
  const [models, modelsAt] = byKey ? [account.keyModels.length, account.keyModelsAt] : [account.models.length, account.modelsAt];
  useEffect(() => {
    if (ready && (!models || Date.now() - modelsAt > MODELS_TTL)) send({ type: byKey ? 'chat:key-models' : 'chat:models' }).catch(() => {});
  }, [ready, byKey, models, modelsAt]);

  const context = (): Context => ({ schoolId: school.id, school: school.name, name: me.data?.data.name || '', model: model?.slug || '', effort: account.effort, mode: account.mode });

  const onSend = async (question: string, images: Attachment[] = []) => {
    setNotice('');
    pinned.current = true;
    const error = await ask(id, question, context(), images);
    if (error) {
      setNotice(error);
      return false;
    }
    if (!currentId) navigate(`/chat/${id}`, { replace: true });
    return true;
  };
  const onRetry = async () => {
    const error = await retryAnswer(id, context());
    if (error) setNotice(error);
  };
  const open = (target: string | null) => {
    setHistoryOpen(false);
    setNotice('');
    pinned.current = true;
    if (target) navigate(`/chat/${target}`);
    else {
      setNewId(crypto.randomUUID());
      navigate('/chat');
    }
  };
  const remove = async (target: string) => {
    forget(target);
    await deleteConversation(target);
    if (target === id) open(null);
  };

  const turns = conversation?.turns || [];
  const lastIndex = turns.length - 1;
  // Keep the newest text in view while it streams, unless the student scrolled up.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  });

  const running = useMemo(() => new Set(jobs.keys()), [jobs, job?.parts, job?.status]);

  if (!ready) return byKey ? <KeySetup /> : <SignIn account={account} />;

  return (
    <div className={cn('flex h-[calc(100dvh-3.5rem)] min-h-0 md:h-dvh', fillHeight)} style={keyboardStyle(keyboard)}>
      {/* The list has its own column from lg up, and on a foldable's inner screen. On a phone the
          Samtaler button swaps it in for the conversation (both stay mounted, so a draft survives). */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-surface-2/40 lg:block mobile:fold:block">
        <ConversationList conversations={conversations} current={currentId} running={running} onOpen={open} onDelete={remove} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-border px-4 py-2.5 sm:px-6 mobile:px-2 mobile:py-1.5 mobile:fold:px-4">
          <Button size="icon-sm" variant="ghost" className="lg:hidden mobile:fold:hidden" aria-label="Samtaler" aria-expanded={historyOpen} onClick={() => setHistoryOpen((v) => !v)}>
            <History />
          </Button>
          {/* In the phone app the title is in the top bar (usePageBar above); here it only keeps the row's spacing. */}
          <h1 className="min-w-0 flex-1 truncate text-[15px] font-semibold mobile:invisible">{conversation?.title || 'Assistent'}</h1>
          <ModelPicker account={account} />
          <Button size="icon-sm" variant="ghost" aria-label="Ny samtale" title="Ny samtale" onClick={() => open(null)}>
            <SquarePen />
          </Button>
        </header>
        {historyOpen && (
          <div className="max-h-[50vh] border-b border-border bg-surface-2/40 lg:hidden mobile:max-h-none mobile:min-h-0 mobile:flex-1 mobile:border-b-0 mobile:fold:hidden">
            <ConversationList conversations={conversations} current={currentId} running={running} onOpen={open} onDelete={remove} />
          </div>
        )}
        <div
          ref={scroller}
          className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain', historyOpen && 'mobile:max-[37.5rem]:hidden')}
          onScroll={(e) => {
            const el = e.currentTarget;
            pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
        >
          {!turns.length && !job ? (
            <Empty onPick={onSend} />
          ) : (
            <div className="mx-auto w-full max-w-[760px] space-y-6 px-4 py-6 sm:px-6">
              {turns.map((turn, i) =>
                turn.role === 'user' ? (
                  <div key={i} className="flex flex-col items-end gap-1.5">
                    {turn.images?.length ? (
                      <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
                        {turn.images.map((src, j) => (
                          <button
                            key={j}
                            type="button"
                            onClick={() => setViewing({ images: turn.images!.map((thumb, k) => ({ thumb, key: turn.imageKeys?.[k] })), index: j })}
                            aria-label={`Vis vedhæftet billede ${j + 1} stort`}
                            title="Vis stort"
                            className="max-w-full cursor-zoom-in rounded-xl transition-[filter] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            <SentImage thumb={src} saved={turn.imageKeys?.[j]} single={turn.images!.length === 1} />
                          </button>
                        ))}
                      </div>
                    ) : null}
                    {turn.text && <div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent-soft px-3.5 py-2 text-[14.5px] whitespace-pre-wrap text-accent-soft-fg mobile:text-[15.5px] mobile:[overflow-wrap:anywhere]">{turn.text}</div>}
                  </div>
                ) : (
                  <Assistant key={i} turn={turn} base={base} usage={!byKey} onRetry={i === lastIndex && !job && (turn.retry || turn.stopped) ? onRetry : undefined} />
                ),
              )}
              {job && <Assistant turn={{ role: 'assistant', parts: job.parts }} base={base} status={job.status} />}
              {!job && turns.at(-1)?.role === 'user' && (
                <button type="button" onClick={onRetry} className="text-[13px] font-semibold text-accent underline underline-offset-4">
                  Prøv at få svar igen
                </button>
              )}
              <ImageViewer images={viewing?.images || []} index={viewing?.index ?? null} onIndexChange={(index) => setViewing((v) => (v && index !== null ? { ...v, index } : null))} />
            </div>
          )}
        </div>
        <div className={cn('mx-auto w-full max-w-[760px] px-4 pb-4 sm:px-6 mobile:px-3 mobile:pb-2', historyOpen && 'mobile:max-[37.5rem]:hidden')}>
          {(notice || (!model && message)) && <p className="mb-2 text-[13px] text-danger" role="alert">{notice || message}</p>}
          {/* Only OpenRouter says which models take images; elsewhere the button stays, and a refusal is retried without them (agent.ts). */}
          <Composer onSend={onSend} onStop={() => stop(id)} onNotice={setNotice} running={!!job} disabled={!model} canAttach={!byKey || model?.images !== false} />
          <p className={cn('mt-1.5 text-center text-[11.5px] text-fg-subtle', keyboard > 0 && 'mobile:hidden')}>Svarene kommer fra {byKey ? 'en AI-model' : 'ChatGPT'} og kan tage fejl. Tjek vigtige frister i Lectio.</p>
        </div>
      </div>
    </div>
  );
}
