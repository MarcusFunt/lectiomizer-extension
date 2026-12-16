// The first-run walkthrough: shown once after the first sign-in (Settings.tour === 'pending',
// set when the school is picked) and again from Indstillinger → Skole → "Vis rundtur".
// Each step spotlights an element marked with data-tour="…" in the shell; steps whose
// element isn't on screen (the phone layout has no sidebar) show as a centred card.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, ArrowRight, Check, Monitor, Moon, PartyPopper, Sun, X } from 'lucide-react';
import { useSettings } from '@/lib/settings';
import { useLectioPage } from '@/lib/lectio/query';
import { PATHS } from '@/lib/lectio/paths';
import { readUser } from './UserBadge';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { ACCENTS } from '@/features/settings/AppearanceSettings';
import { cn } from '@/lib/cn';
import { isMac } from '@/lib/platform';

const MOD = isMac ? '⌘' : 'Ctrl';

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-border bg-surface-2 px-1.5 py-px font-sans text-[11.5px] text-fg-muted">{children}</kbd>;
}

interface Step {
  id: string;
  /** data-tour value of the element to spotlight; none = centred card. */
  target?: string;
  title: ReactNode;
  body: ReactNode;
  /** Only in the desktop layout, where the sidebar is on screen. */
  desktopOnly?: boolean;
}

/** The first visible element with this data-tour value (desktop sidebar and phone header both carry some). */
function findTarget(name: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function useTargetRect(name: string | undefined) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (!name) return setRect(null);
    let el = findTarget(name);
    el?.scrollIntoView({ block: 'nearest' });
    const measure = () => {
      if (!el?.isConnected) el = findTarget(name);
      setRect(el ? el.getBoundingClientRect() : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (el) ro.observe(el);
    ro.observe(document.body);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    // The sidebar groups and the page load in after the tour starts.
    const timer = window.setInterval(measure, 400);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      window.clearInterval(timer);
    };
  }, [name]);
  return rect;
}

function useDesktop() {
  const query = '(min-width: 768px)'; // Tailwind's md, where the sidebar shows
  const [desktop, setDesktop] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const onChange = () => setDesktop(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return desktop;
}

const PAD = 6;
const CARD_W = 340;
const GAP = 14;

/** Places the card beside the spotlight: right, below, above or left – whichever fits first. */
function cardPosition(rect: DOMRect | null, cardH: number): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(CARD_W, vw - 32);
  if (!rect) return { width: w, left: (vw - w) / 2, top: Math.max(16, (vh - cardH) / 2) };
  // Phones: a centred card above or below the spotlight, so it doesn't jump sideways between steps.
  if (vw < CARD_W + 2 * GAP + 32 * 2) {
    const below = rect.bottom + PAD + GAP;
    const top = below + cardH + 16 <= vh ? below : Math.max(16, rect.top - PAD - GAP - cardH);
    return { width: w, left: (vw - w) / 2, top };
  }
  const clampX = (x: number) => Math.min(Math.max(16, x), vw - w - 16);
  const clampY = (y: number) => Math.min(Math.max(16, y), vh - cardH - 16);
  if (rect.right + GAP + w + 16 <= vw) return { width: w, left: rect.right + PAD + GAP, top: clampY(rect.top + rect.height / 2 - cardH / 2) };
  if (rect.bottom + GAP + cardH + 16 <= vh) return { width: w, left: clampX(rect.left + rect.width / 2 - w / 2), top: rect.bottom + PAD + GAP };
  if (rect.top - GAP - cardH - 16 >= 0) return { width: w, left: clampX(rect.left + rect.width / 2 - w / 2), top: rect.top - PAD - GAP - cardH };
  if (rect.left - GAP - w - 16 >= 0) return { width: w, left: rect.left - PAD - GAP - w, top: clampY(rect.top + rect.height / 2 - cardH / 2) };
  return { width: w, left: (vw - w) / 2, top: vh - cardH - 16 };
}

function Personalize() {
  const { settings, update } = useSettings();
  const accent = settings.accent ?? 'blue';
  return (
    <div className="mt-4 space-y-3 rounded-xl border border-border bg-surface-2/60 p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium">Tema</span>
        <Segmented
          value={settings.theme}
          onChange={(theme) => update({ theme })}
          options={[
            { value: 'system', label: <Monitor className="size-3.5" aria-label="System" /> },
            { value: 'light', label: <Sun className="size-3.5" aria-label="Lyst" /> },
            { value: 'dark', label: <Moon className="size-3.5" aria-label="Mørkt" /> },
          ]}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium">Farve</span>
        <div role="radiogroup" aria-label="Accentfarve" className="flex gap-1.5">
          {ACCENTS.map((a) => (
            <button
              key={a.value}
              type="button"
              role="radio"
              aria-checked={accent === a.value}
              aria-label={a.label}
              title={a.label}
              onClick={() => update({ accent: a.value })}
              className={cn('flex size-6 items-center justify-center rounded-full border-2 transition-transform hover:scale-110', accent === a.value ? 'border-fg' : 'border-transparent')}
              style={{ background: a.swatch }}
            >
              {accent === a.value && <Check className="size-3 text-white" strokeWidth={3} />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Tour({ paletteOpen, openPalette }: { paletteOpen: boolean; openPalette: () => void }) {
  const { settings, update } = useSettings();
  const navigate = useNavigate();
  const active = settings.tour === 'pending';
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const [triedSearch, setTriedSearch] = useState(false);
  const me = useLectioPage(PATHS.home, readUser, { staleTime: 10 * 60_000, enabled: active });
  const firstName = me.data?.data.name?.split(' ')[0];

  const desktop = useDesktop();
  let steps: Step[] = [
    {
      id: 'welcome',
      title: firstName ? `Velkommen, ${firstName}!` : 'Velkommen til Lectiomizer!',
      body: (
        <>
          Du er logget ind, og alt kommer direkte fra dit eget Lectio. Lad os tage en rundtur på under et minut, så du ved, hvor tingene er.
        </>
      ),
    },
    {
      id: 'nav',
      target: 'nav',
      title: 'Hele Lectio i én menu',
      body: (
        <>
          Skema, opgaver, lektier, beskeder, karakterer og fravær ligger altid {desktop ? 'her' : 'i menuen'}.{' '}
          {desktop ? (
            <>
              Du kan også hoppe direkte med tasterne <Kbd>1</Kbd>–<Kbd>9</Kbd>.
            </>
          ) : (
            'Under Studie og Skolen finder du studieplan, bøger, elever, lærere, hold og lokaler.'
          )}
        </>
      ),
    },
    {
      id: 'home',
      target: 'header',
      title: 'Overblikket',
      body: (
        <>
          Her ser du dagens moduler, hvad der sker nu, kommende afleveringer og nye beskeder. Tryk <b>Tilpas</b> for at flytte rundt på kortene eller skjule dem.
        </>
      ),
    },
    {
      id: 'search',
      target: 'search',
      title: triedSearch ? 'Sådan!' : 'Prøv at søge',
      body: triedSearch ? (
        <>Søgningen finder sider, elever, lærere, hold og lokaler. Den er altid lige ved hånden, uanset hvilken side du er på.</>
      ) : desktop ? (
        <>
          Tryk <Kbd>{MOD}</Kbd> + <Kbd>K</Kbd> eller klik på feltet for at finde en side, en lærer, et hold eller et lokale. Luk søgningen igen med <Kbd>Esc</Kbd>.
        </>
      ) : (
        <>Tryk på forstørrelsesglasset for at finde en side, en lærer, et hold eller et lokale.</>
      ),
    },
    {
      id: 'bell',
      target: 'bell',
      title: 'Notifikationer',
      body: <>Lectiomizer tjekker Lectio i baggrunden – også når fanen er lukket – og siger til ved skemaændringer, nye beskeder, opgaver og karakterer.</>,
    },
    {
      id: 'groups',
      target: 'groups',
      desktopOnly: true,
      title: 'Studie og Skolen',
      body: <>Foldet sammen her: studieplan, undervisningsbeskrivelser, bøger og studiekort – og skolens elever, lærere, hold og lokaler med deres skemaer.</>,
    },
    {
      id: 'chat',
      target: 'nav-chat',
      desktopOnly: true,
      title: 'Assistenten',
      body: <>Spørg om dit skema, dine lektier eller en opgave – assistenten slår svaret op i dit Lectio. Den kan kun læse, aldrig aflevere eller sende noget.</>,
    },
    {
      id: 'settings',
      target: 'settings',
      desktopOnly: true,
      title: 'Indstillinger',
      body: <>Vælg hvilke notifikationer du vil have, synkronisér skemaet til Google Kalender og giv dine fag egne farver og navne.</>,
    },
    {
      id: 'done',
      title: (
        <span className="flex items-center gap-2">
          <PartyPopper className="size-5 text-accent" /> Gør det til dit eget
        </span>
      ),
      body: (
        <>
          Vælg et tema og en farve – du kan altid ændre det i Indstillinger.
          <Personalize />
        </>
      ),
    },
  ];
  if (!desktop) steps = steps.filter((s) => !s.desktopOnly);
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index === steps.length - 1;

  // Start on the overview, after the shell has had a moment to lay out.
  useEffect(() => {
    if (!active) return void setReady(false);
    setIndex(0);
    setTriedSearch(false);
    navigate('/');
    const t = window.setTimeout(() => setReady(true), 500);
    return () => window.clearTimeout(t);
  }, [active, navigate]);

  const finish = useCallback(() => update({ tour: 'done' }), [update]);
  const next = useCallback(() => (last ? finish() : setIndex((i) => i + 1)), [last, finish]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  // The search step: opening the palette counts as having tried it.
  useEffect(() => {
    if (active && paletteOpen && step.id === 'search') setTriedSearch(true);
  }, [active, paletteOpen, step.id]);

  useEffect(() => {
    if (!active || !ready || paletteOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        // Enter on a focused button clicks it; don't also step forward.
        if (e.key === 'Enter' && e.target instanceof Element && e.target.closest('[data-tour-card] button')) return;
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') back();
      else return;
      e.stopPropagation();
    };
    // Capture, so the shell's number shortcuts don't navigate away mid-tour.
    const block = (e: KeyboardEvent) => {
      const k = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
      if (!k && !e.metaKey && !e.ctrlKey && /^[0-9]$/.test(e.key)) e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keydown', block, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keydown', block, true);
    };
  }, [active, ready, paletteOpen, next, back, finish]);

  const rect = useTargetRect(active && ready ? step.target : undefined);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(220);
  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight);
  });
  useEffect(() => {
    // The card itself, not its button: Enter/→ still step on, and the button doesn't wear a focus ring on every step.
    cardRef.current?.focus({ preventScroll: true });
  }, [index, ready]);

  if (!active || !ready || paletteOpen) return null;

  // Kept 2px inside the viewport, so the outline isn't cut off at the screen edge (phone header buttons).
  const spot = rect && (() => {
    const left = Math.max(2, rect.left - PAD);
    const top = Math.max(2, rect.top - PAD);
    const right = Math.min(window.innerWidth - 2, rect.right + PAD);
    const bottom = Math.min(window.innerHeight - 2, rect.bottom + PAD);
    return { left, top, width: right - left, height: bottom - top };
  })();
  const interactive = step.id === 'search' && !triedSearch;

  return (
    <div className="fixed inset-0 z-[60]" aria-live="polite">
      {/* Clicks outside the card do nothing, so the tour isn't lost by accident. */}
      <svg className="absolute inset-0 size-full animate-in" aria-hidden>
        <defs>
          <mask id="tour-mask">
            <rect width="100%" height="100%" fill="white" />
            {spot && <rect x={spot.left} y={spot.top} width={spot.width} height={spot.height} rx={12} fill="black" className="transition-all duration-300 ease-out" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="oklch(0.15 0.01 60 / 0.55)" mask="url(#tour-mask)" />
      </svg>
      {spot && (
        <div
          aria-hidden={!interactive}
          role={interactive ? 'button' : undefined}
          aria-label={interactive ? 'Åbn søgning' : undefined}
          onClick={interactive ? openPalette : undefined}
          className={cn(
            'absolute rounded-xl outline-2 outline-offset-0 outline-accent transition-[left,top,width,height] duration-300 ease-out',
            interactive ? 'cursor-pointer' : 'pointer-events-none',
          )}
          style={spot}
        >
          {interactive && <span className="absolute -inset-1 tour-attention rounded-xl ring-2 ring-accent/60" />}
        </div>
      )}
      <div
        ref={cardRef}
        data-tour-card
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className="absolute rounded-2xl border border-border bg-surface p-5 shadow-pop outline-none transition-[top,left] duration-300 ease-out animate-pop"
        style={cardPosition(rect, cardH)}
        key={step.id}
      >
        <button type="button" onClick={finish} aria-label="Afslut rundtur" className="absolute top-3 right-3 rounded-md p-1 text-fg-subtle hover:bg-surface-2 hover:text-fg">
          <X className="size-4" />
        </button>
        <h2 id="tour-title" className="pr-6 text-[16px] font-semibold tracking-[-0.01em]">{step.title}</h2>
        <div className="mt-1.5 text-[13.5px] leading-relaxed text-pretty text-fg-muted">{step.body}</div>
        {/* The buttons wrap onto their own line when dots + both buttons don't fit (phones, first step). */}
        <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-3">
          <div className="flex flex-1 gap-1" aria-label={`Trin ${index + 1} af ${steps.length}`}>
            {steps.map((s, i) => (
              <span key={s.id} className={cn('h-1.5 shrink-0 rounded-full transition-all', i === index ? 'w-4 bg-accent' : i < index ? 'w-1.5 bg-accent/50' : 'w-1.5 bg-border-strong')} />
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {index === 0 ? (
              <Button variant="ghost" size="sm" onClick={finish}>Spring over</Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={back} aria-label="Tilbage"><ArrowLeft /></Button>
            )}
            {interactive ? (
              <Button variant="ghost" size="sm" data-tour-next onClick={next}>Senere</Button>
            ) : (
              <Button variant="primary" size="sm" data-tour-next onClick={next}>
                {index === 0 ? 'Vis mig rundt' : last ? 'Kom i gang' : 'Næste'} {!last && <ArrowRight />}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
