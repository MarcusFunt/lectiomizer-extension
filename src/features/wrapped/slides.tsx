// The slides of Lectio Wrapped, built from the numbers in ./stats. A slide is
// left out when its numbers aren't there (no assignments, no absence …).
import { useState, type ReactNode } from 'react';
import { BedDouble, CalendarX2, Coffee, Compass, Download, Flame, Footprints, HeartHandshake, Hourglass, LoaderCircle, Mail, PackageCheck, RotateCcw, Share2, Sunrise, Target, TrendingDown, Zap } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtNumber, type AbsenceTimeline, type AssignmentStats, type LessonStats, type MessageStats, type Persona } from './stats';
import { Rise, useCountUp, type Slide, type Theme } from './Story';
import { canShareImage, saveSummaryImage, type ImageSummary } from './image';

export const THEMES = {
  violet: { bg: '#2a0f5c', fg: '#ffffff', accent: '#ffd84d', blobs: ['#ff4fd8', '#6c3bff'] },
  lime: { bg: '#c8f560', fg: '#10230a', accent: '#10230a', blobs: ['#7ee04a', '#f5ff9e'] },
  pink: { bg: '#ff3d7f', fg: '#ffffff', accent: '#ffe14d', blobs: ['#ffb03a', '#b0127a'] },
  green: { bg: '#0e1b14', fg: '#ffffff', accent: '#1ed760', blobs: ['#1ed760', '#0a5a34'] },
  blue: { bg: '#1438d6', fg: '#ffffff', accent: '#9ff0ff', blobs: ['#4fc3ff', '#7b2cff'] },
  orange: { bg: '#ff7a1f', fg: '#2a0d00', accent: '#2a0d00', blobs: ['#ffcc33', '#e0301e'] },
  sunrise: { bg: '#ffc93c', fg: '#2b1400', accent: '#c2410c', blobs: ['#ff7a3d', '#fff1a8'] },
  red: { bg: '#c8102e', fg: '#ffffff', accent: '#ffd2d9', blobs: ['#ff6b5b', '#5c0a24'] },
  teal: { bg: '#0f6e6e', fg: '#ffffff', accent: '#b8fff0', blobs: ['#2fe0c0', '#0a3f5c'] },
  indigo: { bg: '#24125e', fg: '#ffffff', accent: '#c7b8ff', blobs: ['#5b5bff', '#e14bff'] },
  mint: { bg: '#b8f0d8', fg: '#06301f', accent: '#06301f', blobs: ['#5fd6a8', '#f0fff8'] },
  sky: { bg: '#8fd3ff', fg: '#06203a', accent: '#06203a', blobs: ['#ffffff', '#3a8dff'] },
  flame: { bg: '#1a0b05', fg: '#ffffff', accent: '#ff8a1f', blobs: ['#ff4d1f', '#ffb347'] },
  plum: { bg: '#5a1a5e', fg: '#ffffff', accent: '#ffb8f0', blobs: ['#c13cff', '#ff5f8f'] },
  cream: { bg: '#fff3dc', fg: '#2b1a05', accent: '#d9480f', blobs: ['#ffc078', '#ffe8cc'] },
  persona: { bg: 'linear-gradient(160deg, #ff4fd8 0%, #6c3bff 55%, #1438d6 100%)', fg: '#ffffff', accent: '#ffd84d', blobs: ['#ffd84d', '#4fc3ff'] },
  summary: { bg: '#121212', fg: '#ffffff', accent: '#1ed760', blobs: ['#6c3bff', '#0a5a34'] },
} satisfies Record<string, Theme>;

export interface WrappedData {
  year: string;
  period: string;
  lessons: LessonStats;
  tasks: AssignmentStats | null;
  away: { label: string; value: string; percent: number } | null;
  timeline?: AbsenceTimeline | null;
  messages?: MessageStats | null;
  persona: Persona;
}

const monthShort = (year: number, month: number) => new Date(year, month, 1).toLocaleDateString('da-DK', { month: 'short' }).replace('.', '');
const monthLong = (year: number, month: number) => new Date(year, month, 1).toLocaleDateString('da-DK', { month: 'long' });
const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' });
const capitalize = (t: string) => t.replace(/^./, (c) => c.toUpperCase());
const longDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' });
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const plural = (n: number, one: string, many: string) => `${fmtNumber(n)} ${n === 1 ? one : many}`;

/** Font size that keeps a word on one line in the slide (cqw = % of the slide's width). */
export const fitSize = (text: string, max: number) => `${Math.min(max, 132 / Math.max(3, text.length))}cqw`;

function Eyebrow({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <Rise delay={delay}>
      <p className="text-[clamp(17px,5.2cqw,24px)] leading-snug font-semibold">{children}</p>
    </Rise>
  );
}

function Big({ children, size = '24cqw', delay = 250, className }: { children: ReactNode; size?: string; delay?: number; className?: string }) {
  return (
    <div className={cn('wr-pop', className)} style={{ animationDelay: `${delay}ms` }}>
      <p className="leading-[0.9] font-black tracking-[-0.045em] tabular-nums break-words" style={{ fontSize: size }}>
        {children}
      </p>
    </div>
  );
}

function Body({ children, delay = 900, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <Rise delay={delay} className={className}>
      <p className="text-[clamp(15px,4.4cqw,20px)] leading-snug font-medium opacity-90">{children}</p>
    </Rise>
  );
}

function Count({ value, max = 32 }: { value: number; max?: number }) {
  const shown = useCountUp(value);
  return <Big size={fitSize(fmtNumber(value), max)}>{fmtNumber(Math.round(shown))}</Big>;
}

function Center({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 flex-col justify-center gap-5">{children}</div>;
}

function Icon({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <Rise delay={delay}>
      <div className="flex size-14 items-center justify-center rounded-2xl bg-current/10 [&_svg]:size-7">{children}</div>
    </Rise>
  );
}

export function buildSlides(data: WrappedData, actions: { onReplay: () => void; onClose: () => void }): Slide[] {
  const s = data.lessons;
  const slides: Slide[] = [];
  const add = (id: string, theme: Theme, content: ReactNode, duration?: number) => slides.push({ id, theme, content, duration });

  // 1. Hours
  const films = Math.round(s.hours / 2);
  add(
    'hours',
    THEMES.lime,
    <Center>
      <Eyebrow>I år har du siddet i undervisning i</Eyebrow>
      <Count value={s.hours} max={32} />
      <Eyebrow delay={600}>timer.</Eyebrow>
      <Body>
        Det er {plural(s.held, 'modul', 'moduler')} på {plural(s.days, 'skoledag', 'skoledage')}
        {films >= 2 && <> – eller {fmtNumber(films)} film i træk</>}.
        {s.longestDay && s.longestDay.count >= 4 && <> Din længste dag var {longDate(s.longestDay.date)}: {s.longestDay.count} moduler fra {s.longestDay.from} til {s.longestDay.to}.</>}
      </Body>
    </Center>,
  );

  // 2. Top subjects
  if (s.topSubjects.length >= 2) {
    const max = s.topSubjects[0].hours || 1;
    add(
      'top-five',
      THEMES.green,
      <div className="flex flex-1 flex-col justify-center gap-6">
        <Eyebrow>Dine top-fag</Eyebrow>
        <ol className="space-y-4">
          {s.topSubjects.map((t, i) => (
            <Rise key={t.subject} delay={250 + i * 180}>
              <li className="flex items-center gap-4">
                <span className="w-8 text-[clamp(28px,9cqw,44px)] leading-none font-black tabular-nums" style={{ color: THEMES.green.accent }}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[clamp(18px,6cqw,28px)] leading-tight font-bold">{t.subject}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div className="wr-grow-x h-full rounded-full" style={{ width: `${(t.hours / max) * 100}%`, background: THEMES.green.accent, animationDelay: `${400 + i * 180}ms` }} />
                    </div>
                    <span className="w-16 text-right text-[13px] font-medium tabular-nums opacity-75">{fmtNumber(t.hours)} t</span>
                  </div>
                </div>
              </li>
            </Rise>
          ))}
        </ol>
        <Body delay={250 + s.topSubjects.length * 180 + 300}>
          {s.topSubjects[0].subject} alene fyldte {pct(s.topSubjects[0].count, s.held)} % af al din undervisning.
        </Body>
      </div>,
      8500,
    );
  }

  // 3. The schedule in numbers: gaps, lie-ins, mornings, early finishes
  if (s.gaps > 0 || s.sleepIns > 0 || s.earlyFinishes > 0 || s.early > 0) {
    const facts: { icon: ReactNode; value: number; label: string }[] = [];
    if (s.gaps > 0) facts.push({ icon: <Hourglass />, value: s.gapHours || s.gaps, label: s.gapHours ? `timer i ${s.gaps === 1 ? 'ét hul' : `${fmtNumber(s.gaps)} huller`} mellem modulerne` : `huller mellem modulerne` });
    if (s.sleepIns > 0) facts.push({ icon: <BedDouble />, value: s.sleepIns, label: s.sleepIns === 1 ? 'sovemorgen, fordi første modul blev aflyst' : 'sovemorgener, fordi første modul blev aflyst' });
    if (s.early > 0 && pct(s.early, s.held) >= 25) facts.push({ icon: <Sunrise />, value: s.early, label: `moduler før kl. 9 (${pct(s.early, s.held)} % af dem alle)` });
    if (s.earlyFinishes > 0) facts.push({ icon: <Coffee />, value: s.earlyFinishes, label: s.earlyFinishes === 1 ? 'dag med fri inden kl. 12' : 'dage med fri inden kl. 12' });
    add(
      'free',
      THEMES.sky,
      <div className="flex flex-1 flex-col justify-center gap-6">
        <Eyebrow>Dit skema i tal</Eyebrow>
        <ul className="space-y-5">
          {facts.map((f, i) => (
            <Rise key={f.label} delay={300 + i * 350}>
              <li className="flex items-center gap-4">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-current/10 [&_svg]:size-6">{f.icon}</div>
                <div className="min-w-0">
                  <p className="text-[clamp(32px,11cqw,52px)] leading-none font-black tabular-nums">{fmtNumber(f.value)}</p>
                  <p className="mt-0.5 text-[clamp(14px,4.2cqw,18px)] leading-snug font-semibold opacity-85">{f.label}</p>
                </div>
              </li>
            </Rise>
          ))}
        </ul>
        {s.latestEnd && s.latestEnd.time >= '15:00' && (
          <Body delay={300 + facts.length * 350 + 200}>
            Det seneste du gik hjem fra skole var kl. {s.latestEnd.time} {longDate(s.latestEnd.date)}.
          </Body>
        )}
      </div>,
      8500,
    );
  }

  // 4. Cancelled
  add(
    'cancelled',
    THEMES.red,
    s.cancelled > 0 ? (
      <Center>
        <Icon><CalendarX2 /></Icon>
        <Eyebrow delay={150}>Bonus-fritid! Der blev aflyst</Eyebrow>
        <Count value={s.cancelled} max={32} />
        <Eyebrow delay={600}>moduler.</Eyebrow>
        <Body>
          Det gav dig {plural(s.cancelledHours, 'time', 'timer')} ekstra fri.
          {s.mostCancelled && <> {s.mostCancelled.subject} blev aflyst oftest ({s.mostCancelled.count} gange).</>}
        </Body>
      </Center>
    ) : (
      <Center>
        <Icon><CalendarX2 /></Icon>
        <Eyebrow delay={150}>Aflyste moduler</Eyebrow>
        <Big size="34cqw">0</Big>
        <Body>Ingen aflysninger i år. Alt blev til noget!</Body>
      </Center>
    ),
  );

  // 5. Messages
  const m = data.messages;
  if (m && m.threads > 0) {
    add(
      'messages',
      THEMES.plum,
      <Center>
        <Icon><Mail /></Icon>
        <Eyebrow delay={150}>Din indbakke fik travlt med</Eyebrow>
        <Count value={m.threads} max={32} />
        <Eyebrow delay={600}>{m.threads === 1 ? 'beskedtråd med aktivitet' : 'beskedtråde med aktivitet'} i år.</Eyebrow>
        <Body>
          {m.received !== null && <>{plural(m.received, 'tråd', 'tråde')} startet af andre, {fmtNumber(m.started)} startet af dig med aktivitet i år. </>}
          {m.topSender && m.topSender.count >= 2 && <>{m.topSender.name} startede flest tråde med dig ({m.topSender.count}). </>}
          {m.busiestMonth && m.busiestMonth.count >= 3 && <>Flest tråde blev senest ændret i {monthLong(m.busiestMonth.year, m.busiestMonth.month)}. </>}
          {m.unread > 0 ? <>Og {plural(m.unread, 'tråd', 'tråde')} ligger stadig ulæst …</> : <>Og du har læst dem alle. Respekt.</>}
        </Body>
      </Center>,
    );
  }

  // 6. Assignments
  if (data.tasks && data.tasks.total > 0) {
    const t = data.tasks;
    add(
      'tasks',
      THEMES.indigo,
      <Center>
        <Icon><Target /></Icon>
        <Eyebrow delay={150}>Du afleverede</Eyebrow>
        <Count value={t.delivered} max={32} />
        <Eyebrow delay={600}>{t.delivered === 1 ? 'opgave' : 'opgaver'} af {fmtNumber(t.total)}.</Eyebrow>
        {t.hours > 0 && (
          <Body>
            Det er {plural(t.hours, 'elevtime', 'elevtimer')} – {t.delivered === t.total ? 'og du nåede dem alle. Stærkt!' : 'godt kæmpet.'}
          </Body>
        )}
      </Center>,
    );
  }

  // 7. Streak
  const t = data.timeline;
  if (t?.streak && t.streak.days >= 3) {
    add(
      'streak',
      THEMES.flame,
      <Center>
        <Icon><Flame /></Icon>
        <Eyebrow delay={150}>Din længste streak var</Eyebrow>
        <Count value={t.streak.days} max={34} />
        <Eyebrow delay={600}>skoledage i træk uden fravær.</Eyebrow>
        <Body>
          Fra {shortDate(t.streak.from)} til {shortDate(t.streak.to)}.{' '}
          {t.currentStreak >= 3 && t.currentStreak < t.streak.days
            ? <>Lige nu står du på {plural(t.currentStreak, 'dag', 'dage')} – kan du slå rekorden?</>
            : t.currentStreak === t.streak.days
              ? <>Og den kører stadig. Bliv ved!</>
              : <>I alt var du der hele dagen på {plural(t.cleanDays, 'skoledag', 'skoledage')}.</>}
        </Body>
      </Center>,
    );
  }

  // 8. Absence month by month
  const absenceMonths = t?.months.filter((m) => m.held >= 5) || [];
  if (t && absenceMonths.length >= 3 && absenceMonths.some((m) => m.missed > 0)) {
    const max = Math.max(...absenceMonths.map((m) => m.percent), 1);
    const isBest = (m: { year: number; month: number }) => !!t.best && t.best.year === m.year && t.best.month === m.month;
    add(
      'absence-months',
      THEMES.cream,
      <div className="flex flex-1 flex-col justify-center gap-6">
        <Icon><TrendingDown /></Icon>
        <Eyebrow delay={150}>Dit fravær måned for måned</Eyebrow>
        <div className="flex h-[48cqw] items-end gap-1.5" aria-hidden>
          {absenceMonths.map((m, i) => (
            <div key={`${m.year}-${m.month}`} className="flex h-full flex-1 flex-col items-center gap-1.5">
              <div className="relative w-full flex-1">
                <div
                  className="wr-grow-y absolute inset-x-0 bottom-0 rounded-md"
                  style={{ height: `${Math.max(3, (m.percent / max) * 100)}%`, background: isBest(m) ? THEMES.cream.accent : 'rgb(0 0 0 / 0.22)', animationDelay: `${300 + i * 70}ms` }}
                />
              </div>
              <span className={cn('text-[10.5px] font-semibold', isBest(m) ? 'opacity-100' : 'opacity-70')}>{monthShort(m.year, m.month)}</span>
            </div>
          ))}
        </div>
        <Body delay={1200}>
          {data.away && <>Du var til stede {fmtNumber(Math.max(0, Math.round((100 - data.away.percent) * 10) / 10))} % af tiden. </>}
          {t.best && (
            <>
              <b className="font-extrabold">{capitalize(monthLong(t.best.year, t.best.month))}</b> var din bedste måned med {fmtNumber(t.best.percent)} % fravær.
            </>
          )}
          {t.drop && t.drop.from - t.drop.to >= 1 && (
            <> Det største fald kom i {monthLong(t.drop.year, t.drop.month)}: fra {fmtNumber(t.drop.from)} % til {fmtNumber(t.drop.to)} %.</>
          )}
        </Body>
      </div>,
      8500,
    );
  }

  // 9. Absence (when there is no month chart)
  if (data.away && !slides.some((x) => x.id === 'absence-months')) {
    const present = Math.max(0, Math.round((100 - data.away.percent) * 10) / 10);
    add(
      'absence',
      THEMES.mint,
      <Center>
        <Icon><Footprints /></Icon>
        <Eyebrow delay={150}>Du var til stede i</Eyebrow>
        <Big size={fitSize(`${fmtNumber(present)} %`, 28)}>{fmtNumber(present)} %</Big>
        <Eyebrow delay={600}>af tiden.</Eyebrow>
        <Body>
          {data.away.label || 'Fravær'}: {data.away.value}. {data.away.percent < 5 ? 'Flot fremmøde!' : data.away.percent < 10 ? 'Godt gået.' : 'Næste år bliver dit år.'}
        </Body>
      </Center>,
    );
  }

  // 10. Lectio type
  add(
    'persona',
    THEMES.persona,
    <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
      <Eyebrow>Din Lectio-type er …</Eyebrow>
      <div className="wr-pop relative flex size-[46cqw] items-center justify-center" style={{ animationDelay: '500ms' }}>
        <div className="wr-spin absolute inset-0 rounded-full border-[3px] border-dashed border-white/40" />
        <div className="flex size-[78%] items-center justify-center rounded-full bg-white/15 backdrop-blur-sm [&_svg]:size-[45%]">
          <PersonaIcon id={data.persona.id} />
        </div>
      </div>
      <Big size={fitSize(data.persona.title, 16)} delay={900}>{data.persona.title}</Big>
      <Body delay={1400} className="max-w-[34ch]">{data.persona.text}</Body>
      {data.persona.traits.length > 0 && (
        <Rise delay={1900} className="flex flex-wrap justify-center gap-2">
          <span className="w-full text-[12px] font-bold tracking-[0.06em] uppercase opacity-75">Med et strejf af</span>
          {data.persona.traits.map((trait) => (
            <span key={trait} className="rounded-full bg-white/15 px-3 py-1 text-[13px] font-bold">{trait}</span>
          ))}
        </Rise>
      )}
    </div>,
    8000,
  );

  // 11. Summary
  add('summary', THEMES.summary, <Summary data={data} {...actions} />, 0);
  return slides;
}

function PersonaIcon({ id }: { id: Persona['id'] }) {
  switch (id) {
    case 'loyal':
      return <HeartHandshake />;
    case 'early':
      return <Coffee />;
    case 'specialist':
      return <Target />;
    case 'explorer':
      return <Compass />;
    case 'unlucky':
      return <CalendarX2 />;
    case 'marathon':
      return <Footprints />;
    case 'streak':
      return <Flame />;
    case 'social':
      return <Mail />;
    case 'deliverer':
      return <PackageCheck />;
    case 'comeback':
      return <TrendingDown />;
    case 'gaps':
      return <Hourglass />;
    case 'sleeper':
      return <BedDouble />;
    default:
      return <Zap />;
  }
}

export function summaryImage(data: WrappedData): ImageSummary {
  const s = data.lessons;
  return {
    year: data.year,
    period: data.period,
    persona: data.persona.title,
    topSubjects: s.topSubjects.map((t) => t.subject),
    tiles: [
      { value: fmtNumber(s.hours), label: 'timer i undervisning' },
      data.timeline?.streak && data.timeline.streak.days >= 3
        ? { value: fmtNumber(data.timeline.streak.days), label: 'dages længste streak' }
        : { value: fmtNumber(s.held), label: 'moduler' },
      { value: fmtNumber(s.cancelled), label: 'aflyste moduler' },
      data.tasks && data.tasks.total > 0
        ? { value: fmtNumber(data.tasks.delivered), label: 'afleveringer' }
        : data.messages && data.messages.threads > 0
          ? { value: fmtNumber(data.messages.threads), label: 'beskedtråde' }
          : { value: fmtNumber(s.days), label: 'skoledage' },
    ],
  };
}

function Summary({ data, onReplay, onClose }: { data: WrappedData; onReplay: () => void; onClose: () => void }) {
  const s = data.lessons;
  const image = summaryImage(data);
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');
  const share = canShareImage();
  const save = async () => {
    setState('saving');
    try {
      await saveSummaryImage(image, share);
      setState('idle');
    } catch {
      setState('error');
    }
  };
  return (
    <div className="-mx-2 flex flex-1 flex-col gap-3.5">
      <Rise className="relative shrink-0 overflow-hidden rounded-3xl p-4 sm:p-5" style={{ background: THEMES.persona.bg }}>
        <div aria-hidden className="absolute -top-10 -right-10 size-40 rounded-full bg-[#ffd84d] opacity-60 blur-2xl" />
        <p className="relative text-[13px] font-semibold opacity-90">Mit Lectio Wrapped</p>
        <p className="relative text-[clamp(40px,15cqw,72px)] leading-none font-black tracking-[-0.04em]">{data.year}</p>
        <p className="relative mt-1 text-[12.5px] opacity-85">{data.period}</p>
        <p className="relative mt-3 text-[12px] font-semibold opacity-85">Min Lectio-type</p>
        <p className="relative text-[clamp(22px,7.5cqw,34px)] leading-tight font-extrabold">{data.persona.title}</p>
      </Rise>
      <Rise delay={200}>
        <p className="mb-1.5 text-[12px] font-semibold text-[#b3b3b3]">Top-fag</p>
        <ol className="space-y-0.5">
          {s.topSubjects.map((t, i) => (
            <li key={t.subject} className="flex gap-2.5 text-[clamp(15px,4.6cqw,19px)] font-bold">
              <span className="w-4 tabular-nums text-[#1ed760]">{i + 1}</span>
              <span className="truncate">{t.subject}</span>
            </li>
          ))}
        </ol>
      </Rise>
      <Rise delay={350} className="grid grid-cols-2 gap-x-4 gap-y-3">
        {image.tiles.map((t) => (
          <div key={t.label}>
            <p className="text-[12px] font-semibold text-[#b3b3b3]">{t.label}</p>
            <p className="text-[clamp(24px,8cqw,36px)] leading-tight font-black tabular-nums">{t.value}</p>
          </div>
        ))}
      </Rise>
      <Rise delay={500} className="mt-auto flex shrink-0 flex-col gap-2 pt-1">
        <button
          type="button"
          onClick={save}
          disabled={state === 'saving'}
          title="Billedet viser kun dine egne tal – ingen navne på andre."
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#1ed760] text-[15px] font-bold text-black transition hover:scale-[1.02] hover:bg-[#3be477] active:scale-[0.98] disabled:opacity-70 [&_svg]:size-[18px]"
        >
          {state === 'saving' ? <LoaderCircle className="animate-spin" /> : share ? <Share2 /> : <Download />}
          {state === 'error' ? 'Prøv igen' : share ? 'Del dit Wrapped' : 'Gem som billede'}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onReplay} className="flex h-11 items-center justify-center gap-2 rounded-full bg-white/10 text-[14px] font-semibold transition hover:bg-white/20 [&_svg]:size-4">
            <RotateCcw /> Se igen
          </button>
          <button type="button" onClick={onClose} className="flex h-11 items-center justify-center rounded-full bg-white/10 text-[14px] font-semibold transition hover:bg-white/20">
            Luk
          </button>
        </div>
      </Rise>
    </div>
  );
}
