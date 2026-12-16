import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, BookOpen, CalendarDays, Trash2, Check, CheckCircle2, ChevronRight, CirclePause, Copy, ExternalLink, KeyRound, Loader2, LogOut, Monitor, Moon, Palette, RefreshCw, Search, ShieldCheck, SlidersHorizontal, Sparkles, Sun, ThumbsUp, TriangleAlert, Wrench, type LucideIcon } from 'lucide-react';
import { Page, PageHeader, usePageBar } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Badge } from '@/components/ui/badge';
import { roomVotesOn, studienetOn, teacherVotesOn, useSettings } from '@/lib/settings';
import { useStudienetAccess } from '@/features/studienet/StudienetRelated';
import { originalLectioUrl } from '@/lib/takeover';
import { extApi, isExtension } from '@/lib/storage';
import { fmtTime, relativeDay } from '@/lib/format';
import { send, useAccount, useCalendarStatus, usePrefs } from '@/lib/sync/hooks';
import { BUILT_IN_CLIENT_ID, INTERVALS, WEEK_CHOICES } from '@/lib/sync/store';
import { FEED_KEY, FEED_STATUS_KEY, feedUrl, webcalUrl, type FeedPrefs, type FeedStatus } from '@/lib/sync/feed';
import { cn } from '@/lib/cn';
import { can, isMobile } from '@/lib/platform';
import { BRIDGE_DEFAULTS, BRIDGE_KEY, BRIDGE_ORIGINS, BRIDGE_STATUS_KEY, DEFAULT_PORT, newToken, saveBridge, type BridgePrefs, type BridgeStatus } from '@/lib/agent/bridge';
import { connectChatGPT, useChatAccount, useStored } from '@/features/chat/hooks';
import { requestKeyPermissions, saveAccount, type ChatAccount } from '@/lib/agent/account';
import { CUSTOM_PROVIDER, PROVIDERS, checkBaseUrl, isLocalUrl, providerOf } from '@/lib/agent/completions';
import { clearPhotoCache, photoCacheStats } from '@/lib/photo-cache';
import { clearSavedPages, savedPageCount } from '@/lib/lectio/offline';
import { requestVotesPermissions } from '@/lib/votes';
import { VOTES_PERMISSION_KEY } from '@/features/people/votes';
import { SubjectColorSettings } from './SubjectColors';
import { Row } from './Row';
import { AppearanceSettings, StartPageRow } from './AppearanceSettings';
import { NoticeTypes, QuietHours } from './NotificationOptions';

const redirectUrl: string = (() => {
  try {
    return extApi?.identity?.getRedirectURL?.() ?? '';
  } catch {
    return '';
  }
})();

function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-2 py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg" title={value}>{value}</code>
      <Button size="sm" variant="ghost" aria-label={label} onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
        {copied ? <Check /> : <Copy />} {copied ? 'Kopieret' : 'Kopiér'}
      </Button>
    </div>
  );
}

/** The extension's background script, or the phone app's stand-in for it (src/lib/platform.ts), answers `send`. */
const hosted = isExtension || isMobile;

/** Shown until a client id exists: how to make one, and where to paste it. */
function ClientIdSetup({ value, onSave }: { value: string; onSave: (id: string) => void }) {
  const [draft, setDraft] = useState(value);
  const valid = /^[\w-]+\.apps\.googleusercontent\.com$/.test(draft.trim());
  return (
    <div className="space-y-3 border-t border-border bg-surface-2/40 px-5 mobile:px-4 py-4">
      <div>
        <div className="text-[13.5px] font-medium">Opsætning: Google-klient-ID</div>
        <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[12.5px] text-fg-muted">
          <li>Opret et projekt i <a className="text-accent-soft-fg underline" href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">Google Cloud Console</a> og aktivér <b>Google Calendar API</b>.</li>
          <li>Under <b>Google Auth Platform</b>: vælg <i>External</i>, behold <i>Testing</i>, tilføj dig selv som testbruger og scopet <code className="font-mono">calendar.app.created</code>.</li>
          <li>Opret en OAuth-klient af typen <b>Web application</b> med denne adresse som <i>Authorized redirect URI</i>:</li>
        </ol>
      </div>
      {redirectUrl ? <CopyField value={redirectUrl} label="Kopiér redirect-adresse" /> : <p className="text-[12.5px] text-fg-subtle">(Adressen vises, når Lectiomizer kører som udvidelse.)</p>}
      <div className="text-[12.5px] text-fg-muted">4. Indsæt klient-ID'et her:</div>
      <div className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="1234-abc.apps.googleusercontent.com" className="font-mono text-[12.5px]" aria-label="Google-klient-ID" />
        <Button onClick={() => onSave(draft.trim())} disabled={!valid || draft.trim() === value}>Gem</Button>
      </div>
    </div>
  );
}

function when(ts?: number) {
  if (!ts) return 'aldrig';
  const d = new Date(ts);
  return `${relativeDay(d)} kl. ${fmtTime(d)}`;
}

/** One card of rows. The category's own heading sits above, so a card only needs a title when its category has several. */
function Section({ title, description, children, aside }: { title?: string; description?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <Card className="overflow-hidden" data-setting={title}>
      {title && (
        <div className="flex items-start gap-3 border-b border-border px-5 mobile:px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <h3 className="text-[14px] font-semibold tracking-[-0.01em]">{title}</h3>
            {description && <p className="mt-0.5 text-[12.5px] text-fg-muted">{description}</p>}
          </div>
          {aside}
        </div>
      )}
      <div className="divide-y divide-border">{children}</div>
    </Card>
  );
}

function StatusLine({ state, message, children }: { state?: string; message?: string; children: ReactNode }) {
  const Icon = state === 'error' ? TriangleAlert : state === 'syncing' ? Loader2 : state === 'paused' ? CirclePause : CheckCircle2;
  return (
    <div className={cn('flex items-start gap-2 px-5 mobile:px-4 py-3 text-[12.5px]', state === 'error' ? 'bg-danger-soft text-danger-soft-fg' : 'bg-surface-2/60 text-fg-muted')}>
      <Icon className={cn('mt-px size-3.5 shrink-0', state === 'syncing' && 'animate-spin', state === 'ok' && 'text-success')} />
      <span>
        {children}
        {message && <span className="block">{message}</span>}
      </span>
    </div>
  );
}

function NotificationSettings() {
  const [prefs, save] = usePrefs();
  const account = useAccount();
  const status = account.status || {};
  const [busy, setBusy] = useState(false);
  const checkNow = async () => {
    setBusy(true);
    await send({ type: 'check-now' }).catch(() => {});
    setBusy(false);
  };
  const checking = busy || status.state === 'syncing';
  // The phone asks the student itself the first time; after a no, only the phone's own settings can change it.
  const [denied, setDenied] = useState(false);
  const setSystem = async (system: boolean) => {
    save({ system });
    setDenied(false);
    if (isMobile && isExtension && system) setDenied((await send({ type: 'notifications:allow' }).catch(() => null))?.ok === false);
  };
  return (
    <Section>
      <Row label="Systemnotifikationer" hint={isMobile ? 'Vis en notifikation på telefonen, når der er nyt.' : 'Vis en notifikation fra browseren, når der er nyt.'}>
        <Switch label="Systemnotifikationer" checked={prefs.system} onChange={setSystem} />
      </Row>
      {denied && prefs.system && <StatusLine state="error">Telefonen har ikke givet Lectiomizer lov til at sende notifikationer. Slå dem til under Lectiomizer i telefonens indstillinger.</StatusLine>}
      <NoticeTypes prefs={prefs} save={save} />
      <QuietHours prefs={prefs} save={save} />
      <Row label="Tjek Lectio" hint={`Hvor ofte der tjekkes for nyt, mens ${can.backgroundChecks ? 'browseren' : 'appen'} er åben.`}>
        <Select value={prefs.interval} onChange={(e) => save({ interval: Number(e.target.value) })} aria-label="Interval">
          {INTERVALS.map((i) => (
            <option key={i.minutes} value={i.minutes}>{i.label}</option>
          ))}
        </Select>
        <Button size="md" onClick={checkNow} disabled={checking}>
          <RefreshCw className={cn(checking && 'animate-spin')} /> Tjek nu
        </Button>
      </Row>
      <Row
        name="Tjek ved åbning og genindlæsning"
        label={isMobile ? 'Tjek ved åbning' : 'Tjek ved åbning og genindlæsning'}
        hint={isMobile ? 'Hent også nyt fra Lectio, når du åbner appen – ikke kun i det valgte interval.' : 'Hent også nyt fra Lectio, når du åbner eller genindlæser siden – ikke kun i det valgte interval.'}
      >
        <Switch label="Tjek ved åbning og genindlæsning" checked={prefs.checkOnOpen} onChange={(checkOnOpen) => save({ checkOnOpen })} />
      </Row>
      <StatusLine state={checking ? 'syncing' : status.state} message={status.state !== 'syncing' ? status.message : ''}>
        {checking ? 'Tjekker Lectio…' : `Sidst tjekket ${when(status.checkedAt)}.`}
      </StatusLine>
    </Section>
  );
}

/** A subsection heading inside the Kalender card. */
function SubHeading({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div data-setting={typeof children === 'string' ? children : undefined} className="flex items-center gap-2 bg-surface-2/40 px-5 mobile:px-4 py-2 text-[12px] font-medium tracking-wide text-fg-subtle uppercase">
      <span className="flex-1">{children}</span>
      {aside}
    </div>
  );
}

function GoogleCalendar() {
  const { settings } = useSettings();
  const [prefs, save] = usePrefs();
  const status = useCalendarStatus();
  const [busy, setBusy] = useState<'' | 'connect' | 'sync' | 'disconnect'>('');
  const [error, setError] = useState('');
  const run = async (kind: typeof busy, message: Record<string, unknown>) => {
    setBusy(kind);
    setError('');
    const r = await send(message).catch((e: Error) => ({ ok: false, message: e.message }));
    if (!r?.ok && r?.message) setError(r.message);
    setBusy('');
  };
  // Firefox's consent to send website content (the schedule) to Google is given at install.
  const connect = () => run('connect', { type: 'calendar:connect' });
  return (
    <>
      <SubHeading aside={prefs.connected ? <Badge tone="success">Forbundet</Badge> : null}>Google Kalender</SubHeading>
      {!prefs.connected ? (
        <div className="px-5 mobile:px-4 py-4">
          <ul className="mb-4 space-y-1.5 text-[13px] text-fg-muted">
            <li>• Skemaet kommer i en separat “Lectio”-kalender og opdateres ved hvert tjek af Lectio.</li>
            <li>• Lectiomizer kan kun se og ændre den kalender, den selv opretter – aldrig dine andre kalendere.</li>
            <li>• Ændrede moduler bliver grønne, aflyste røde, og lektier/noter kommer med i beskrivelsen.</li>
          </ul>
          <Button variant="primary" onClick={connect} disabled={!!busy || !isExtension || !(prefs.googleClientId || BUILT_IN_CLIENT_ID)}>
            {busy === 'connect' ? <Loader2 className="animate-spin" /> : <CalendarDays />} Forbind Google Kalender
          </Button>
        </div>
      ) : (
        <>
          <Row label="Google-konto" hint={prefs.email || 'Ukendt konto'}>
            <Button variant="ghost" onClick={() => run('disconnect', { type: 'calendar:disconnect' })} disabled={!!busy}>
              <LogOut /> Afbryd
            </Button>
          </Row>
          <Row label="Synkronisér" hint="Sker automatisk ved hvert tjek af Lectio.">
            <Button onClick={() => run('sync', { type: 'calendar:sync-now', schoolId: settings.school?.id })} disabled={!!busy || status.state === 'syncing'}>
              <RefreshCw className={cn((busy === 'sync' || status.state === 'syncing') && 'animate-spin')} /> Synkronisér nu
            </Button>
          </Row>
          <StatusLine state={status.state === 'idle' ? 'ok' : status.state} message={status.message}>
            {status.state === 'syncing'
              ? 'Synkroniserer…'
              : status.syncedAt
                ? `Synkroniseret ${when(status.syncedAt)} · ${status.lessons ?? 0} moduler i ${status.weeks ?? 0} uger.`
                : 'Ikke synkroniseret endnu.'}
          </StatusLine>
          {status.reconnect && (
            <div className="px-5 mobile:px-4 py-3">
              <Button variant="soft" onClick={connect} disabled={!!busy}>Forbind igen</Button>
            </div>
          )}
        </>
      )}
      {!prefs.connected && (!BUILT_IN_CLIENT_ID || prefs.googleClientId) && (
        <ClientIdSetup value={prefs.googleClientId} onSave={(googleClientId) => save({ googleClientId })} />
      )}
      {error && <div className="bg-danger-soft px-5 mobile:px-4 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </>
  );
}

/** A secret link that Proton, Apple, Outlook and other calendars subscribe to (src/lib/sync/feed.ts). */
function CalendarLink() {
  const { settings } = useSettings();
  const feed = useStored<FeedPrefs>(FEED_KEY, { enabled: false, token: '', write: '' });
  const status = useStored<FeedStatus>(FEED_STATUS_KEY, {});
  const [busy, setBusy] = useState<'' | 'toggle' | 'renew' | 'sync'>('');
  const [confirmRenew, setConfirmRenew] = useState(false);
  const run = async (kind: typeof busy, message: Record<string, unknown>) => {
    setBusy(kind);
    await send({ ...message, schoolId: settings.school?.id }).catch(() => {});
    setBusy('');
  };
  const on = feed.enabled && !!feed.token;
  const syncing = busy === 'sync' || status.state === 'syncing';
  return (
    <>
      <SubHeading
        aside={
          <>
            <Badge tone="info" title="Funktionen er ny og kan ændre sig. Sig til, hvis noget ikke virker.">Preview</Badge>
            {on && <Badge tone="success">Slået til</Badge>}
          </>
        }
      >
        Proton, Apple, Outlook og andre
      </SubHeading>
      <Row
        label="Kalenderlink"
        hint="Et hemmeligt link, som din kalender abonnerer på. Skemaet bliver lagt krypteret på Lectiomizers server og opdateres ved hvert tjek af Lectio. Funktionen er ny (preview), så sig til, hvis noget ikke virker."
      >
        <Switch
          label="Kalenderlink"
          checked={on}
          disabled={!hosted || !!feed.revocationPending || busy === 'toggle' || !settings.school?.id}
          onChange={(enabled) => run('toggle', { type: enabled ? 'feed:enable' : 'feed:disable' })}
        />
      </Row>
      {feed.revocationPending && (
        <div className="space-y-2 px-5 py-3" role="status">
          <p>Opdateringer er stoppet. Det gamle link er ikke bekræftet slettet.</p>
          <Button onClick={() => run('toggle', { type: 'feed:disable' })} disabled={!!busy}>Prøv at slette igen</Button>
        </div>
      )}
      {on && (
        <>
          <div className="space-y-3 px-5 mobile:px-4 py-4">
            <CopyField value={feedUrl(feed.token)} label="Kopiér kalenderlink" />
            <div className="flex flex-wrap gap-2">
              <Button variant="soft" onClick={() => window.open(webcalUrl(feed.token), '_blank')}>
                <ExternalLink /> Åbn i kalender-app
              </Button>
              <Button onClick={() => run('sync', { type: 'feed:sync-now' })} disabled={!!busy || syncing}>
                <RefreshCw className={cn(syncing && 'animate-spin')} /> Opdatér nu
              </Button>
              {confirmRenew ? (
                <Button variant="ghost" onClick={() => { setConfirmRenew(false); run('renew', { type: 'feed:renew' }); }} disabled={!!busy}>
                  <KeyRound /> Ja, lav et nyt link
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => setConfirmRenew(true)} disabled={!!busy}>
                  <KeyRound /> Nyt link
                </Button>
              )}
            </div>
            {confirmRenew && <p className="text-[12.5px] text-fg-muted">Det gamle link holder op med at virke, og du skal abonnere igen med det nye.</p>}
            <ul className="space-y-1.5 text-[12.5px] text-fg-muted">
              <li>
                • <b>Proton Kalender:</b> Indstillinger → Kalendere → <i>Tilføj kalender</i> → <i>Tilføj fra URL</i>, og indsæt linket.
              </li>
              <li>• <b>Apple og Outlook:</b> Tryk “Åbn i kalender-app”, eller abonnér på linket fra internettet.</li>
              <li>• Kalender-apps henter selv ændringer, men nogle gør det kun få gange i døgnet.</li>
              <li>• Alle med linket kan se dit skema. Del det ikke, og lav et nyt, hvis det er sluppet ud.</li>
            </ul>
          </div>
          <StatusLine state={syncing ? 'syncing' : status.state === 'idle' || !status.state ? 'ok' : status.state} message={!syncing ? status.message : ''}>
            {syncing
              ? 'Opdaterer kalenderen…'
              : status.syncedAt
                ? `Opdateret ${when(status.syncedAt)} · ${status.lessons ?? 0} moduler i ${status.weeks ?? 0} uger${status.deadlines ? ` og ${status.deadlines} afleveringsfrister` : ''}.`
                : 'Ikke opdateret endnu.'}
          </StatusLine>
        </>
      )}
    </>
  );
}

function CalendarSettings() {
  const [prefs, save] = usePrefs();
  const feed = useStored<FeedPrefs>(FEED_KEY, { enabled: false, token: '', write: '' });
  return (
    <Section>
      {can.googleCalendar && <GoogleCalendar />}
      <CalendarLink />
      {(prefs.connected || feed.enabled) && (
        <>
          <SubHeading>Hvad kommer med</SubHeading>
          <Row label="Antal uger" hint="Denne uge og de kommende uger.">
            <Select value={prefs.weeks} onChange={(e) => save({ weeks: Number(e.target.value) })} aria-label="Antal uger">
              {WEEK_CHOICES.map((w) => (
                <option key={w} value={w}>{w === 1 ? '1 uge' : `${w} uger`}</option>
              ))}
            </Select>
          </Row>
          <Row label="Medtag aflyste moduler" hint="Vises som “Aflyst: …” og blokerer ikke tiden.">
            <Switch label="Medtag aflyste moduler" checked={prefs.cancelled} onChange={(cancelled) => save({ cancelled })} />
          </Row>
          <Row label="Afleveringsfrister" hint="Opgaver, du ikke har afleveret, som “Aflevering: …” ved fristen. Forsvinder, når du har afleveret.">
            <Switch label="Afleveringsfrister" checked={prefs.deadlines} onChange={(deadlines) => save({ deadlines })} />
          </Row>
        </>
      )}
    </Section>
  );
}

/** Anonymous 👍/👎 on teachers and rooms. On by default; turning one on here also asks for the server's host. */
function TeacherVotesSettings() {
  const { settings, update } = useSettings();
  const client = useQueryClient();
  const [error, setError] = useState('');
  const toggle = async (key: 'teacherVotes' | 'roomVotes', on: boolean) => {
    setError('');
    // In the click: the extension needs permission to reach the server.
    if (on) {
      const granted = await requestVotesPermissions();
      client.setQueryData(VOTES_PERMISSION_KEY, granted);
      if (!granted) return setError('Lectiomizer skal have lov til at kontakte sin server for at vise og gemme bedømmelser.');
    }
    update({ [key]: on });
  };
  return (
    <Section title="Bedømmelser" description="Giv dine lærere og skolens lokaler 👍 eller 👎. Du har én stemme per lærer og lokale og kan altid ændre eller fjerne den.">
      <Row label="Bedøm lærere" hint={teacherVotesOn(settings) ? 'Slået til. Du ser og giver bedømmelser på lærernes sider.' : 'Slået fra. Du ser ingen bedømmelser af lærere.'}>
        <Switch label="Bedøm lærere" checked={teacherVotesOn(settings)} onChange={(on) => toggle('teacherVotes', on)} />
      </Row>
      <Row label="Bedøm lokaler" hint={roomVotesOn(settings) ? 'Slået til. Du ser og giver bedømmelser på lokalernes sider.' : 'Slået fra. Du ser ingen bedømmelser af lokaler.'}>
        <Switch label="Bedøm lokaler" checked={roomVotesOn(settings)} onChange={(on) => toggle('roomVotes', on)} />
      </Row>
      <div className="flex items-start gap-2 bg-surface-2/60 px-5 mobile:px-4 py-3 text-[12.5px] leading-relaxed text-fg-muted">
        <ShieldCheck className="mt-[3px] size-3.5 shrink-0" />
        <p>
          Når du åbner en lærers eller et lokales side eller stemmer, sender Lectiomizer din skoles nummer, lærerens eller lokalets Lectio-id og dit elev-id til
          Lectiomizers server. Serveren laver dem straks om til koder, der ikke kan læses tilbage, og gemmer kun koderne og din stemme – aldrig navne, id'er
          eller din IP-adresse. Andre ser kun ét samlet tal (👍 minus 👎), når mindst 5 har stemt, og ikke hvem der har stemt hvad. Lærere kan fravælge bedømmelser.
        </p>
      </div>
      {error && <div className="bg-danger-soft px-5 mobile:px-4 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </Section>
  );
}

function StudienetSettings() {
  const { settings, update } = useSettings();
  const { grant } = useStudienetAccess();
  const [error, setError] = useState('');
  const on = studienetOn(settings);
  const toggle = async (next: boolean) => {
    setError('');
    // In the click: the extension needs permission to search studienet.dk.
    if (next && isExtension && !(await grant())) return setError('Lectiomizer skal have lov til at søge på studienet.dk for at vise relaterede artikler.');
    update({ studienet: next });
  };
  return (
    <Section title="Studienet.dk" description="Find noter og artikler om det, du har for, med studienet.dks egen søgning.">
      <Row
        label="Relateret på studienet.dk"
        hint={on ? 'Slået til. Du ser relaterede artikler på moduler, opgaver, lektier og i iBøger.' : 'Slået fra. Du ser ingen forslag fra studienet.dk.'}
      >
        <Switch label="Relateret på studienet.dk" checked={on} onChange={(next) => void toggle(next)} />
      </Row>
      <div className="flex items-start gap-2 bg-surface-2/60 px-5 mobile:px-4 py-3 text-[12.5px] leading-relaxed text-fg-muted">
        <ShieldCheck className="mt-[3px] size-3.5 shrink-0" />
        <p>Lectiomizer sender kun modulets, opgavens eller sidens titel og faget til studienet.dks søgning – aldrig dit navn, dit login eller andet fra Lectio. Mange artikler på studienet.dk kræver et abonnement.</p>
      </div>
      {error && <div className="bg-danger-soft px-5 mobile:px-4 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </Section>
  );
}

function AssistantSettings() {
  const account = useChatAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setError(await action().catch((e: Error) => e.message));
    setBusy(false);
  };
  const byKey = account.mode === 'key';
  return (
    <Section>
      <Row label="Svar med" hint={byKey ? 'Din egen API-nøgle. Udbyderen tager betaling for brugen. Funktionen er ny (preview), så sig til, hvis noget ikke virker.' : 'Din ChatGPT-plan.'}>
        <Segmented
          value={account.mode}
          onChange={(mode) => {
            setError('');
            saveAccount({ mode });
          }}
          options={[
            { value: 'chatgpt', label: 'ChatGPT-login' },
            { value: 'key', label: <><KeyRound className="size-3.5" /> Egen API-nøgle (preview)</> },
          ]}
        />
      </Row>
      {byKey ? (
        <ApiKeySettings account={account} />
      ) : (
        <>
          <Row
            label="ChatGPT"
            hint={account.connected ? `Logget ind som ${account.email || 'din ChatGPT-konto'}${account.planEnabled ? '' : ' – uden adgang til planen'}.` : account.pending ? (isMobile ? 'Venter på login hos ChatGPT…' : 'Venter på login i ChatGPT-fanen…') : 'Ikke forbundet.'}
          >
            {account.connected ? (
              <Button onClick={() => run(async () => ((await send({ type: 'chat:disconnect' }))?.ok ? '' : 'Kunne ikke logge ud.'))} disabled={busy}>
                <LogOut /> Log ud
              </Button>
            ) : (
              <Button variant="primary" onClick={() => run(() => connectChatGPT())} disabled={busy || account.pending}>
                Fortsæt med ChatGPT
              </Button>
            )}
          </Row>
          {(error || account.message) && <div className="bg-danger-soft px-5 mobile:px-4 py-3 text-[13px] text-danger-soft-fg">{error || account.message}</div>}
        </>
      )}
    </Section>
  );
}

/** "Egen API-nøgle": any OpenAI-compatible provider. The key goes to the background and is never shown again, only its last characters. */
function ApiKeySettings({ account }: { account: ChatAccount }) {
  const [provider, setProvider] = useState(account.keyProvider || providerOf(account.keyBaseUrl) || PROVIDERS[0].id);
  const [baseUrl, setBaseUrl] = useState(account.keyBaseUrl || PROVIDERS[0].baseUrl);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // The account loads from storage after the first render, and changes when a save lands.
  useEffect(() => {
    if (!account.keyBaseUrl) return;
    setBaseUrl(account.keyBaseUrl);
    setProvider(account.keyProvider || providerOf(account.keyBaseUrl));
  }, [account.keyBaseUrl, account.keyProvider]);
  const typed = checkBaseUrl(baseUrl);
  const sameAsSaved = account.keySaved && typed.ok && typed.baseUrl === account.keyBaseUrl;
  const local = isLocalUrl(baseUrl);

  const pick = (id: string) => {
    setProvider(id);
    const preset = PROVIDERS.find((p) => p.id === id);
    if (preset) setBaseUrl(preset.baseUrl);
  };
  const save = async () => {
    setError('');
    // Checked before any await: the permission request below must come first in the click.
    const checked = checkBaseUrl(baseUrl);
    if (!checked.ok) return setError(checked.message);
    if (!key.trim() && !checked.local && !sameAsSaved) return setError('Skriv din API-nøgle.');
    // First await in the click: Firefox only grants permissions during the student's click.
    if (!(await requestKeyPermissions(checked.origin))) return setError(`Lectiomizer skal have lov til at kontakte ${checked.host} for at kunne svare.`);
    setBusy(true);
    const result = await send({ type: 'chat:key-save', provider, baseUrl: checked.baseUrl, key }).catch((e: Error) => ({ ok: false, message: e.message }));
    setBusy(false);
    if (!result?.ok) return setError(result?.message || 'Kunne ikke gemme nøglen.');
    setKey('');
    setBaseUrl(checked.baseUrl);
  };
  const remove = async () => {
    setError('');
    setBusy(true);
    await send({ type: 'chat:key-remove' }).catch(() => {});
    setBusy(false);
  };

  const host = (() => {
    try {
      return new URL(account.keyBaseUrl).host;
    } catch {
      return account.keyBaseUrl;
    }
  })();
  return (
    <>
      <Row label="Udbyder" hint="Alle udbydere med en OpenAI-kompatibel API virker. Vælg Anden, og skriv adressen, hvis din ikke er på listen.">
        <Select value={provider} onChange={(e) => pick(e.target.value)} aria-label="Udbyder" className="w-56">
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
          <option value={CUSTOM_PROVIDER}>Anden</option>
        </Select>
      </Row>
      <Row label="Adresse" hint="Udbyderens API-adresse (base URL).">
        <Input
          value={baseUrl}
          onChange={(e) => {
            setBaseUrl(e.target.value);
            setProvider(providerOf(e.target.value.trim()));
          }}
          placeholder="https://…/v1"
          spellCheck={false}
          aria-label="Adresse"
          className="w-72 font-mono text-[12px] mobile:max-w-full"
        />
      </Row>
      <Row
        name="API-nøgle"
        label={<span className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> API-nøgle</span>}
        hint={sameAsSaved && account.keyHint ? `Gemt (${account.keyHint}). Lad feltet stå tomt for at beholde den.` : local ? 'Ikke nødvendig for en server på din computer.' : 'Lav en nøgle hos udbyderen, og indsæt den her.'}
      >
        <Input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          placeholder={sameAsSaved && account.keyHint ? account.keyHint : local ? 'Valgfri' : 'sk-…'}
          autoComplete="off"
          spellCheck={false}
          aria-label="API-nøgle"
          className="w-56 font-mono text-[12px]"
        />
      </Row>
      <div className="flex flex-wrap items-center justify-end gap-2 px-5 mobile:px-4 py-3">
        {account.keySaved && (
          <Button variant="ghost" onClick={remove} disabled={busy}>
            <Trash2 /> Fjern
          </Button>
        )}
        <Button variant="primary" onClick={save} disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Gem
        </Button>
      </div>
      {account.keySaved && (
        <StatusLine state={account.keyModels.length ? 'ok' : 'error'}>
          {`Gemt til ${host}${account.keyHint ? ` med nøglen ${account.keyHint}` : ''}. `}
          {account.keyModels.length ? `${account.keyModels.length} modeller at vælge mellem i assistenten.` : account.keyMessage}
        </StatusLine>
      )}
      <div className="flex items-start gap-2 bg-surface-2/60 px-5 mobile:px-4 py-3 text-[12.5px] leading-relaxed text-fg-muted">
        <ShieldCheck className="mt-[3px] size-3.5 shrink-0" />
        <p>
          Nøglen gemmes ukrypteret {isMobile ? 'på denne telefon' : 'i din browser på denne computer'} og synkroniseres ikke. Indhold fra Lectio og dine iBøger kan sendes direkte til udbyderen, når du spørger eller beder om en opsummering,
          og udbyderen tager betaling for brugen efter sine egne priser. Fjern nøglen her, og slet den hos udbyderen, hvis den er kommet i forkerte hænder.
        </p>
      </div>
      {error && <div className="bg-danger-soft px-5 mobile:px-4 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </>
  );
}

const SERVER_PATH = '/sti/til/lectiomizer/mcp/server.mjs';

function McpSettings() {
  const prefs = { ...BRIDGE_DEFAULTS, ...useStored<Partial<BridgePrefs>>(BRIDGE_KEY, {}) };
  const status = useStored<BridgeStatus>(BRIDGE_STATUS_KEY, { state: 'off', at: 0 });
  const [error, setError] = useState('');
  const port = prefs.port || DEFAULT_PORT;
  const toggle = async (enabled: boolean) => {
    setError('');
    if (enabled && isExtension) {
      // In the click: the extension may need permission to reach 127.0.0.1.
      const granted = await extApi.permissions.request({ origins: BRIDGE_ORIGINS }).catch(() => false);
      if (!granted) return setError('Lectiomizer skal have lov til at kontakte 127.0.0.1 for at tale med MCP-serveren.');
    }
    await saveBridge({ enabled, token: prefs.token || newToken() });
  };
  const env = `LECTIOMIZER_TOKEN=${prefs.token || '…'}${port !== DEFAULT_PORT ? ` LECTIOMIZER_PORT=${port}` : ''}`;
  const desktop = JSON.stringify(
    { mcpServers: { lectio: { command: 'node', args: [SERVER_PATH], env: { LECTIOMIZER_TOKEN: prefs.token || '…', ...(port !== DEFAULT_PORT ? { LECTIOMIZER_PORT: String(port) } : {}) } } } },
    null,
    2,
  );
  const cli = `claude mcp add lectio ${env.split(' ').map((e) => `-e ${e}`).join(' ')} -- node ${SERVER_PATH}`;
  const state = !prefs.enabled ? 'off' : status.state;
  return (
    <Section
      title="MCP-server"
      description="Brug dine Lectio-data fra Claude, Cursor eller en anden MCP-klient. Klienten starter mcp/server.mjs fra Lectiomizers kildekode; udvidelsen udfører opslagene med dit Lectio-login, mens browseren er åben. Kun læsning."
    >
      <Row label="Tillad MCP-klienter" hint="Udvidelsen forbinder til MCP-serveren på denne computer (127.0.0.1).">
        <Switch label="Tillad MCP-klienter" checked={prefs.enabled} onChange={toggle} />
      </Row>
      {prefs.enabled && (
        <>
          <Row label={<span className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> Nøgle</span>} hint="Klienten skal have samme nøgle i LECTIOMIZER_TOKEN. Lav en ny, hvis den er kommet i forkerte hænder.">
            <Button size="sm" variant="ghost" onClick={() => saveBridge({ token: newToken() })}>
              <RefreshCw /> Ny nøgle
            </Button>
          </Row>
          <div className="space-y-3 px-5 mobile:px-4 py-4">
            <CopyField value={prefs.token} label="Kopiér nøgle" />
            <div className="text-[12.5px] text-fg-muted">Claude Code:</div>
            <CopyField value={cli} label="Kopiér kommando" />
            <div className="text-[12.5px] text-fg-muted">Claude Desktop (claude_desktop_config.json) og andre klienter:</div>
            <div className="relative">
              <pre className="overflow-x-auto rounded-lg border border-border bg-surface-2 p-3 pr-24 font-mono text-[12px]">{desktop}</pre>
              <Button size="sm" variant="ghost" className="absolute top-1.5 right-1.5 mobile:absolute" onClick={() => navigator.clipboard.writeText(desktop)}>
                <Copy /> Kopiér
              </Button>
            </div>
            <p className="text-[12px] text-fg-subtle">Erstat <code className="font-mono">{SERVER_PATH}</code> med stien til din Lectiomizer-mappe. Kræver Node 18+.</p>
          </div>
          <Row label="Port" hint="Skift kun, hvis 47123 er optaget. Sæt også LECTIOMIZER_PORT i klienten.">
            <Input type="number" min={1024} max={65535} value={port} onChange={(e) => saveBridge({ port: Number(e.target.value) || DEFAULT_PORT })} className="w-28" aria-label="Port" />
          </Row>
        </>
      )}
      {prefs.enabled && (
        <StatusLine state={state === 'connected' ? 'ok' : state === 'waiting' && status.message?.includes('afviste') ? 'error' : 'syncing'}>
          {state === 'connected'
            ? `Forbundet til MCP-serveren.${status.lastCall ? ` Seneste opslag: ${status.lastCall.name} ${when(status.lastCall.at)}.` : ''}`
            : status.message || 'Venter på MCP-serveren… Start en MCP-klient, der bruger den.'}
        </StatusLine>
      )}
      {error && <div className="bg-danger-soft px-5 mobile:px-4 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </Section>
  );
}

const megabytes = (bytes: number) => (bytes < 100_000 ? '< 0,1 MB' : `${(bytes / 1_000_000).toLocaleString('da', { maximumFractionDigits: 1 })} MB`);

/** What is kept on this computer to make the app fast and work offline, and a button to forget it all. */
function CacheSettings() {
  const { settings } = useSettings();
  const school = settings.school?.id;
  const client = useQueryClient();
  const [stats, setStats] = useState<{ photos: number; bytes: number; pages: number } | null>(null);
  const [state, setState] = useState<'idle' | 'clearing' | 'done' | 'error'>('idle');
  const refresh = () =>
    Promise.all([photoCacheStats(), school ? savedPageCount(school) : 0])
      .then(([p, pages]) => setStats({ ...p, pages }))
      .catch(() => setStats(null));
  useEffect(() => {
    refresh();
  }, [school]);

  const clear = async () => {
    setState('clearing');
    try {
      await clearPhotoCache();
      if (school) await clearSavedPages(school);
      // Everything read from Lectio this session; what is on screen is fetched again.
      await client.resetQueries();
      setState('done');
    } catch {
      setState('error');
    }
    refresh();
  };

  const summary = stats
    ? [stats.photos ? `${stats.photos} profilbilleder (${megabytes(stats.bytes)})` : 'Ingen profilbilleder', `${stats.pages} ${stats.pages === 1 ? 'side' : 'sider'} til offline-visning`].join(' · ')
    : 'Profilbilleder og sider til offline-visning';
  return (
    <Section title="Gemte data" description="Lectiomizer gemmer profilbilleder i op til 7 dage og dine mest brugte sider, så appen er hurtig og virker uden net.">
      <Row label="Cache" hint={summary}>
        <Button onClick={clear} disabled={state === 'clearing'}>
          {state === 'clearing' ? <Loader2 className="animate-spin" /> : state === 'done' ? <Check /> : <Trash2 />}
          {state === 'done' ? 'Cache ryddet' : 'Ryd cache'}
        </Button>
      </Row>
      {state === 'error' && <StatusLine state="error">Noget af cachen kunne ikke ryddes. Prøv igen.</StatusLine>}
    </Section>
  );
}

type CategoryId = 'generelt' | 'udseende' | 'fag' | 'notifikationer' | 'kalender' | 'funktioner' | 'assistent' | 'avanceret';

interface Category {
  id: CategoryId;
  title: string;
  icon: LucideIcon;
  description: ReactNode;
  /** A few words for the phone's list of categories. */
  summary: string;
  render: () => ReactNode;
}

function GeneralSettings() {
  const { settings, update } = useSettings();
  return (
    <>
      <Section>
        <StartPageRow />
        {can.toolbarPopup && (
          <Row label="Vis overblik fra værktøjslinjen" hint="Knappen i værktøjslinjen viser næste modul og nyt. Slået fra åbner den appen direkte.">
            <Switch label="Vis overblik fra værktøjslinjen" checked={settings.toolbarPopup !== false} onChange={(toolbarPopup) => update({ toolbarPopup })} />
          </Row>
        )}
        {can.takeover && (
          <Row label="Åbn Lectiomizer i stedet for Lectio" hint="Når du åbner Lectios forside, får du Lectiomizer. Klikker du rundt inde i Lectio, eller tilføjer ?lectiomizer=fra til adressen, ser du det originale Lectio.">
            <Switch label="Åbn Lectiomizer i stedet for Lectio" checked={settings.openInsteadOfLectio === true} onChange={(openInsteadOfLectio) => update({ openInsteadOfLectio })} />
          </Row>
        )}
        <Row label="Sendt med Lectiomizer" hint="Tilføj et link til Lectiomizer nederst i de beskeder, du sender herfra.">
          <Switch label="Sendt med Lectiomizer" checked={settings.messageSignature} onChange={(messageSignature) => update({ messageSignature })} />
        </Row>
      </Section>
      <Section title="Skole">
        <Row name="Skift skole" label={settings.school?.name ?? 'Ingen skole'} hint="Lectiomizer bruger dit eget Lectio-login på denne skole.">
          {settings.school && (
            <Button variant="ghost" asChild>
              <a href={originalLectioUrl(settings.school.id)} target="_blank" rel="noreferrer">
                <ExternalLink /> Åbn Lectio
              </a>
            </Button>
          )}
          <Button onClick={() => update({ school: null })}>Skift skole</Button>
        </Row>
        <Row label="Rundtur" hint="Se den korte introduktion til Lectiomizer igen.">
          <Button onClick={() => update({ tour: 'pending' })}>Vis rundtur</Button>
        </Row>
      </Section>
    </>
  );
}

function LookSettings() {
  const { settings, update } = useSettings();
  return (
    <Section>
      <Row label="Tema">
        <Segmented
          value={settings.theme}
          onChange={(theme) => update({ theme })}
          options={[
            { value: 'system', label: <><Monitor className="size-3.5" /> System</> },
            { value: 'light', label: <><Sun className="size-3.5" /> Lyst</> },
            { value: 'dark', label: <><Moon className="size-3.5" /> Mørkt</> },
          ]}
        />
      </Row>
      <AppearanceSettings />
    </Section>
  );
}

const CATEGORIES: Category[] = [
  { id: 'generelt', title: 'Generelt', icon: SlidersHorizontal, description: can.toolbarPopup ? 'Startside, værktøjslinjen, beskeder og din skole.' : 'Startside, beskeder og din skole.', summary: 'Startside, beskeder og skole', render: () => <GeneralSettings /> },
  { id: 'udseende', title: 'Udseende', icon: Palette, description: 'Tema, accentfarve og tæthed.', summary: 'Tema, farve og tæthed', render: () => <LookSettings /> },
  { id: 'fag', title: 'Fag', icon: BookOpen, description: 'Farve, dit eget navn og links for hvert fag.', summary: 'Farver, navne og links', render: () => <Section><SubjectColorSettings /></Section> },
  {
    id: 'notifikationer',
    title: 'Notifikationer',
    icon: Bell,
    description: can.backgroundChecks
      ? 'Lectiomizer tjekker Lectio i baggrunden – også når appen er lukket – og giver besked om ændringer i skemaet, nye beskeder, opgaver, karakterer og frister.'
      : 'Lectiomizer tjekker Lectio, mens appen er åben, og giver besked om ændringer i skemaet, nye beskeder, opgaver, karakterer og frister.',
    summary: 'Hvad du får besked om, og hvornår',
    render: () => <NotificationSettings />,
  },
  {
    id: 'kalender',
    title: 'Kalender',
    icon: CalendarDays,
    description: can.googleCalendar
      ? 'Få dit skema i kalenderen på telefonen – i Google Kalender eller som et kalenderlink til Proton, Apple, Outlook og andre.'
      : 'Få dit skema i telefonens kalender med et kalenderlink – til Apple, Google, Proton, Outlook og andre.',
    summary: 'Skemaet i din kalender',
    render: () => <CalendarSettings />,
  },
  {
    id: 'funktioner',
    title: 'Bedømmelser og studienet',
    icon: ThumbsUp,
    description: 'Bedøm lærere og lokaler, og få forslag til artikler fra studienet.dk.',
    summary: 'Lærere, lokaler og artikler',
    render: () => (
      <>
        <TeacherVotesSettings />
        <StudienetSettings />
      </>
    ),
  },
  {
    id: 'assistent',
    title: 'Assistent',
    icon: Sparkles,
    description:
      'Assistenten kan læse – men ikke ændre – dit skema, opgaver, lektioner, beskeder, karakterer og fravær. Den svarer med din egen ChatGPT-plan (kræver et betalt abonnement, fx Plus) eller med din egen API-nøgle fra en AI-udbyder.',
    summary: 'ChatGPT eller egen API-nøgle',
    render: () => <AssistantSettings />,
  },
  {
    id: 'avanceret',
    title: 'Avanceret',
    icon: Wrench,
    description: can.mcpBridge ? 'MCP-server og de data, Lectiomizer gemmer på computeren.' : 'De data, Lectiomizer gemmer på telefonen.',
    summary: can.mcpBridge ? 'MCP-server og gemte data' : 'Gemte data og cache',
    render: () => (
      <>
        {can.mcpBridge && <McpSettings />}
        <CacheSettings />
      </>
    ),
  },
];

/** Everything the search finds. `name` is the row's data-setting, `words` extra search words. */
const ALL_INDEX: Array<{ name: string; category: CategoryId; hint?: string; words?: string; needs?: keyof typeof can }> = [
  { name: 'Startside', category: 'generelt', hint: 'Siden appen åbner på.', words: 'forside åbner' },
  { name: 'Vis overblik fra værktøjslinjen', category: 'generelt', hint: 'Popup med næste modul og nyt.', words: 'popup knap toolbar ikon', needs: 'toolbarPopup' },
  { name: 'Åbn Lectiomizer i stedet for Lectio', category: 'generelt', hint: 'Lectios forside åbner Lectiomizer.', words: 'erstat overtag forside', needs: 'takeover' },
  { name: 'Sendt med Lectiomizer', category: 'generelt', hint: 'Link nederst i dine beskeder.', words: 'signatur beskeder besked underskrift' },
  { name: 'Skift skole', category: 'generelt', hint: 'Skolen, Lectiomizer bruger.', words: 'skole gymnasium log ud åbn lectio' },
  { name: 'Rundtur', category: 'generelt', hint: 'Se introduktionen igen.', words: 'introduktion guide hjælp tour' },
  { name: 'Tema', category: 'udseende', hint: 'System, lyst eller mørkt.', words: 'mørkt lyst dark mode light nat' },
  { name: 'Accentfarve', category: 'udseende', hint: 'Appens farve.', words: 'farve blå teal cyan havblå koral grøn lilla pink' },
  { name: 'Tæthed', category: 'udseende', hint: 'Normal eller kompakt.', words: 'kompakt plads størrelse' },
  { name: 'Fag', category: 'fag', hint: 'Farve, navn og links for hvert fag.', words: 'fagfarver farver navne omdøb links systime onenote hold' },
  { name: 'Systemnotifikationer', category: 'notifikationer', hint: isMobile ? 'Notifikationer på telefonen.' : 'Notifikationer fra browseren.', words: 'besked push' },
  { name: 'Vælg typer', category: 'notifikationer', hint: 'Skema, beskeder, opgaver, karakterer, fravær og Din dag.', words: 'notifikationer din dag karakterer fravær frister skemaændringer' },
  { name: 'Stilletimer', category: 'notifikationer', hint: 'Ingen notifikationer om natten.', words: 'forstyr ikke stille nat' },
  { name: 'Tjek Lectio', category: 'notifikationer', hint: 'Hvor ofte der tjekkes for nyt.', words: 'interval opdater tjek nu' },
  { name: 'Tjek ved åbning og genindlæsning', category: 'notifikationer', hint: 'Hent nyt, når appen åbnes.', words: 'opdater genindlæs' },
  { name: 'Google Kalender', category: 'kalender', hint: 'Skemaet i Google Kalender.', words: 'google synkronisér forbind', needs: 'googleCalendar' },
  { name: 'Kalenderlink', category: 'kalender', hint: 'Til Proton, Apple, Outlook og andre.', words: 'proton apple icloud outlook ical webcal abonnér google' },
  { name: 'Antal uger', category: 'kalender', hint: 'Hvor langt frem kalenderen går.', words: 'uger' },
  { name: 'Medtag aflyste moduler', category: 'kalender', hint: 'Aflyste moduler i kalenderen.', words: 'aflyst' },
  { name: 'Afleveringsfrister', category: 'kalender', hint: 'Frister i kalenderen.', words: 'deadline aflevering opgaver' },
  { name: 'Bedøm lærere', category: 'funktioner', hint: '👍 eller 👎 på lærerne.', words: 'bedømmelser stemmer lærer tommel' },
  { name: 'Bedøm lokaler', category: 'funktioner', hint: '👍 eller 👎 på lokalerne.', words: 'bedømmelser stemmer lokale tommel' },
  { name: 'Relateret på studienet.dk', category: 'funktioner', hint: 'Forslag til artikler og noter.', words: 'studienet artikler noter' },
  { name: 'Svar med', category: 'assistent', hint: 'ChatGPT-login eller egen API-nøgle.', words: 'assistent ai chatgpt chat' },
  { name: 'ChatGPT', category: 'assistent', hint: 'Log ind eller ud.', words: 'openai login assistent' },
  { name: 'API-nøgle', category: 'assistent', hint: 'Egen nøgle fra en AI-udbyder.', words: 'openai openrouter gemini udbyder nøgle key' },
  { name: 'Tillad MCP-klienter', category: 'avanceret', hint: 'Brug Lectio fra Claude, Cursor m.fl.', words: 'mcp claude cursor server', needs: 'mcpBridge' },
  { name: 'Cache', category: 'avanceret', hint: 'Ryd gemte profilbilleder og sider.', words: 'ryd cache gemte data offline profilbilleder slet' },
];

/** Only what this build can do is found by the search. */
const INDEX = ALL_INDEX.filter((entry) => !entry.needs || can[entry.needs]);

const fold = (text: string) => text.toLocaleLowerCase('da').normalize('NFKD').replace(/[̀-ͯ]/g, '');

function search(query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return INDEX.filter((e) => {
    const category = CATEGORIES.find((c) => c.id === e.category)!;
    const hay = fold(`${e.name} ${e.hint ?? ''} ${e.words ?? ''} ${category.title}`);
    return words.every((w) => hay.includes(w));
  }).sort((a, b) => Number(!fold(a.name).includes(words[0])) - Number(!fold(b.name).includes(words[0])));
}

/** Scroll to a setting and flash it, once the category has rendered (some rows load after a moment). */
function useJumpTo(target: string | null, done: () => void) {
  useEffect(() => {
    if (!target) return;
    let tries = 0;
    const timer = setInterval(() => {
      const el = document.querySelector<HTMLElement>(`[data-setting="${CSS.escape(target)}"]`);
      if (!el && ++tries < 20) return;
      clearInterval(timer);
      done();
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      const soft = getComputedStyle(document.documentElement).getPropertyValue('--color-accent-soft').trim();
      if (soft) el.animate([{ backgroundColor: soft }, { backgroundColor: soft, offset: 0.4 }, { backgroundColor: 'transparent' }], { duration: 1800, easing: 'ease-out' });
    }, 50);
    return () => clearInterval(timer);
  }, [target]);
}

function SearchField({ query, setQuery, onEnter }: { query: string; setQuery: (q: string) => void; onEnter: () => void }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
      <Input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setQuery('');
          if (e.key === 'Enter') onEnter();
        }}
        placeholder="Søg i indstillinger"
        aria-label="Søg i indstillinger"
        className="w-full pl-9"
      />
    </div>
  );
}

function SearchResults({ query, results, onPick }: { query: string; results: ReturnType<typeof search>; onPick: (category: CategoryId, name: string) => void }) {
  return (
    <section aria-live="polite">
      <h2 className="mb-3 text-[13px] text-fg-muted">
        {results.length ? `${results.length} ${results.length === 1 ? 'indstilling' : 'indstillinger'}` : `Ingen indstillinger matcher “${query.trim()}”.`}
      </h2>
      {results.length > 0 && (
        <Card className="divide-y divide-border overflow-hidden">
          {results.map((r) => {
            const c = CATEGORIES.find((x) => x.id === r.category)!;
            return (
              <button key={r.name} type="button" onClick={() => onPick(r.category, r.name)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-surface-2 mobile:px-4 mobile:active:bg-surface-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-muted">
                  <c.icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium text-fg mobile:text-[15px]">{r.name}</span>
                  <span className="block truncate text-[12.5px] text-fg-muted mobile:text-[13px]">
                    {c.title}
                    {r.hint && ` · ${r.hint}`}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-fg-subtle" />
              </button>
            );
          })}
        </Card>
      )}
    </section>
  );
}

/** A foldable's inner screen has room for the categories beside the settings, as in the browser. */
const FOLD = '(min-width: 37.5rem)';
const subscribeFold = (onChange: () => void) => {
  const media = matchMedia(FOLD);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};
const useFolded = () => useSyncExternalStore(subscribeFold, () => matchMedia(FOLD).matches, () => false);

/**
 * The phone: a list of categories, each opening as its own page (the top bar's back
 * button returns to the list), like the phone's own settings.
 */
function PhoneSettings() {
  const [params, setParams] = useSearchParams();
  const active = CATEGORIES.find((c) => c.id === params.get('vis'));
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const results = search(query);
  const searching = query.trim().length > 0;
  useJumpTo(target, () => setTarget(null));
  usePageBar({ title: active?.title ?? 'Indstillinger' });

  // Opening a category is a step forward, so the back button can return to the list.
  const show = (id: CategoryId, setting?: string) => {
    setQuery('');
    setParams({ vis: id });
    if (setting) setTarget(setting);
  };

  if (active) {
    return (
      <Page>
        <section key={active.id} className="animate-in">
          <p className="mb-4 px-1 text-[13.5px] leading-relaxed text-fg-muted">{active.description}</p>
          <div className="space-y-5">{active.render()}</div>
        </section>
      </Page>
    );
  }

  return (
    <Page>
      <SearchField query={query} setQuery={setQuery} onEnter={() => results[0] && show(results[0].category, results[0].name)} />
      <div className="mt-4">
        {searching ? (
          <SearchResults query={query} results={results} onPick={show} />
        ) : (
          <Card className="divide-y divide-border overflow-hidden">
            {CATEGORIES.map((c) => (
              <button key={c.id} type="button" onClick={() => show(c.id)} className="flex min-h-14 w-full items-center gap-3 py-2.5 pr-3 pl-4 text-left active:bg-surface-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-soft-fg">
                  <c.icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium text-fg">{c.title}</span>
                  <span className="block truncate text-[13px] text-fg-muted">{c.summary}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-fg-subtle" />
              </button>
            ))}
          </Card>
        )}
      </div>
      <p className="pt-6 text-center text-[13px] text-fg-subtle">
        <a href="#/wrapped" className="active:text-accent">Lectio Wrapped – dit skoleår i tal</a>
      </p>
    </Page>
  );
}

export default function SettingsPage() {
  const folded = useFolded();
  return isMobile && !folded ? <PhoneSettings /> : <SplitSettings />;
}

/** Categories in a sidebar beside the chosen one: the browser and an unfolded phone. */
function SplitSettings() {
  const [params, setParams] = useSearchParams();
  const active = CATEGORIES.find((c) => c.id === params.get('vis')) ?? CATEGORIES[0];
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const results = search(query);
  const searching = query.trim().length > 0;
  useJumpTo(target, () => setTarget(null));

  const show = (id: CategoryId, setting?: string) => {
    setQuery('');
    setParams({ vis: id }, { replace: true });
    if (setting) setTarget(setting);
    else requestAnimationFrame(() => headingRef.current?.scrollIntoView({ block: 'nearest' }));
  };

  return (
    <Page className="max-w-[1040px]">
      <PageHeader title="Indstillinger" />
      <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8 mobile:fold:grid-cols-[200px_minmax(0,1fr)] mobile:md:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="min-w-0 md:sticky md:top-6 md:self-start mobile:fold:sticky mobile:fold:top-[calc(var(--chrome-top)+1.5rem)] mobile:fold:self-start">
          <SearchField query={query} setQuery={setQuery} onEnter={() => results[0] && show(results[0].category, results[0].name)} />
          <nav aria-label="Kategorier" className="-mx-4 mt-3 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-col md:overflow-visible md:px-0 md:pb-0 mobile:fold:mx-0 mobile:fold:flex-col mobile:fold:overflow-visible mobile:fold:px-0 mobile:fold:pb-0">
            {CATEGORIES.map((c) => {
              const current = !searching && c.id === active.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-current={current ? 'page' : undefined}
                  onClick={() => show(c.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13.5px] whitespace-nowrap transition-colors mobile:min-h-11 mobile:rounded-xl mobile:text-[14.5px] mobile:fold:whitespace-normal',
                    current ? 'bg-linear-to-r from-accent-soft to-secondary-soft font-medium text-accent-soft-fg' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                  )}
                >
                  <c.icon className="size-4 shrink-0" />
                  {c.title}
                </button>
              );
            })}
          </nav>
          <a href="#/wrapped" className="mt-4 hidden px-3 text-[12.5px] text-fg-subtle hover:text-accent hover:underline md:block mobile:fold:block">
            Lectio Wrapped – dit skoleår i tal
          </a>
        </aside>

        <div className="min-w-0">
          {searching ? (
            <SearchResults query={query} results={results} onPick={show} />
          ) : (
            <section key={active.id} className="animate-in">
              <div className="mb-4">
                <h2 ref={headingRef} className="scroll-mt-6 text-[19px] font-semibold tracking-[-0.015em] mobile:scroll-mt-[calc(var(--chrome-top)+1.5rem)]">{active.title}</h2>
                <p className="mt-1 text-[13.5px] text-fg-muted">{active.description}</p>
              </div>
              <div className="space-y-5">{active.render()}</div>
            </section>
          )}
          <p className="pt-6 text-center text-[12.5px] text-fg-subtle md:hidden mobile:fold:hidden">
            <a href="#/wrapped" className="hover:text-accent hover:underline">Lectio Wrapped – dit skoleår i tal</a>
          </p>
        </div>
      </div>
    </Page>
  );
}
