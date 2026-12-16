// Full-screen story player for Lectio Wrapped: one slide at a time with progress
// bars on top, tap right/left (or ←/→) to move, hold to pause, Esc to close.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface Theme {
  /** CSS background of the slide. */
  bg: string;
  fg: string;
  /** Highlight colour (bars, numbers). */
  accent: string;
  /** The two blurred shapes floating behind the text. */
  blobs: [string, string];
}

export interface Slide {
  id: string;
  theme: Theme;
  content: ReactNode;
  /** Milliseconds before moving on; 0 = stay until the student moves on. */
  duration?: number;
}

const DEFAULT_DURATION = 7000;

export function Story({ slides, onClose, label }: { slides: Slide[]; onClose: () => void; label: string }) {
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const [paused, setPaused] = useState(false);
  const fill = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const pressed = useRef<{ t: number; x: number } | null>(null);
  const frame = useRef<HTMLDivElement>(null);

  const slide = slides[Math.min(index, slides.length - 1)];
  const last = index >= slides.length - 1;
  const duration = slide?.duration ?? DEFAULT_DURATION;

  const go = useCallback(
    (to: number) => {
      elapsed.current = 0;
      setIndex(Math.max(0, Math.min(slides.length - 1, to)));
    },
    [slides.length],
  );
  const next = useCallback(() => go(index + 1), [go, index]);
  const prev = useCallback(() => go(index - 1), [go, index]);

  // Restart the clock on every slide (also when the slide list changes under us).
  useEffect(() => {
    elapsed.current = 0;
  }, [index, slide?.id]);

  // Progress of the current slide; the bar is moved directly, not through React.
  useEffect(() => {
    if (!duration) {
      if (fill.current) fill.current.style.transform = 'scaleX(1)';
      return;
    }
    let raf = 0;
    let before = performance.now();
    const tick = (t: number) => {
      const dt = t - before;
      before = t;
      if (!held && !paused && !document.hidden) elapsed.current += dt;
      const p = Math.min(1, elapsed.current / duration);
      if (fill.current) fill.current.style.transform = `scaleX(${p})`;
      if (p >= 1 && !last) next();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration, held, paused, last, next]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose]);

  useEffect(() => {
    frame.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  const interactive = (target: EventTarget) => target instanceof Element && !!target.closest('button, a, [data-no-tap]');
  const onPointerDown = (e: React.PointerEvent) => {
    if (interactive(e.target)) return;
    pressed.current = { t: performance.now(), x: e.clientX };
    setHeld(true);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const press = pressed.current;
    pressed.current = null;
    setHeld(false);
    if (!press || interactive(e.target) || performance.now() - press.t > 300) return;
    const rect = frame.current!.getBoundingClientRect();
    if (press.x - rect.left < rect.width * 0.3) prev();
    else next();
  };

  if (!slide) return null;
  const theme = slide.theme;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0b0b0f] text-white" role="dialog" aria-modal="true" aria-label={label}>
      {/* Desktop: the slide's colours glow behind the frame. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-40 blur-[120px]" style={{ background: theme.bg }} />

      <button
        type="button"
        onClick={prev}
        disabled={index === 0}
        aria-label="Forrige"
        className="relative mr-6 hidden size-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-0 sm:flex"
      >
        <ChevronLeft className="size-5" />
      </button>

      <div
        ref={frame}
        tabIndex={-1}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setHeld(false)}
        onContextMenu={(e) => e.preventDefault()}
        className="@container relative h-[100dvh] w-full touch-manipulation overflow-hidden outline-none select-none sm:aspect-[9/16] sm:h-[min(860px,calc(100dvh-48px))] sm:w-auto sm:rounded-[28px] sm:[clip-path:inset(0_round_28px)] sm:shadow-[0_30px_80px_-20px_rgb(0_0_0/0.6)]"
        style={{ background: theme.bg, color: theme.fg, transition: 'background 500ms ease, color 500ms ease' }}
      >
        <Blobs theme={theme} />

        <div className="absolute inset-x-0 top-0 z-20 px-3 pt-3 mobile:max-sm:pt-[calc(env(safe-area-inset-top)+0.75rem)]">
          <div className="flex gap-1">
            {slides.map((s, i) => (
              <div key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full" style={{ background: `color-mix(in srgb, ${theme.fg} 28%, transparent)` }}>
                <div
                  ref={i === index ? fill : undefined}
                  className="h-full origin-left rounded-full"
                  style={{ background: theme.fg, transform: i < index ? 'scaleX(1)' : 'scaleX(0)' }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex items-center justify-between mobile:mt-1">
            <p className="text-[12px] font-semibold tracking-[0.02em] opacity-80">Lectio Wrapped</p>
            <div className="flex items-center gap-1">
              {!!duration && !last && (
                <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Fortsæt' : 'Pause'} className="flex size-8 items-center justify-center rounded-full transition hover:bg-black/10 mobile:size-11">
                  {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
                </button>
              )}
              <button type="button" onClick={onClose} aria-label="Luk" className="flex size-8 items-center justify-center rounded-full transition hover:bg-black/10 mobile:size-11">
                <X className="size-5" />
              </button>
            </div>
          </div>
        </div>

        <div key={slide.id} className="relative z-10 flex h-full flex-col overflow-y-auto px-7 pt-[72px] pb-6 [scrollbar-width:none] sm:pb-10 mobile:max-sm:pt-[calc(env(safe-area-inset-top)+76px)] mobile:max-sm:pb-[calc(env(safe-area-inset-bottom)+1.5rem)]" aria-live="polite">
          {slide.content}
        </div>
      </div>

      <button
        type="button"
        onClick={next}
        disabled={last}
        aria-label="Næste"
        className="relative ml-6 hidden size-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-0 sm:flex"
      >
        <ChevronRight className="size-5" />
      </button>
    </div>,
    document.body,
  );
}

function Blobs({ theme }: { theme: Theme }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="wr-float absolute -top-[18%] -right-[30%] aspect-square w-[95%] rounded-full opacity-70 blur-3xl transition-colors duration-700" style={{ background: theme.blobs[0] }} />
      <div
        className="wr-float absolute -bottom-[22%] -left-[35%] aspect-square w-[110%] rounded-full opacity-60 blur-3xl transition-colors duration-700"
        style={{ background: theme.blobs[1], animationDelay: '300ms', animationDirection: 'reverse' }}
      />
    </div>
  );
}

/** Fades and rises in, `delay` ms after the slide opens. */
export function Rise({ children, delay = 0, className, style }: { children: ReactNode; delay?: number; className?: string; style?: CSSProperties }) {
  return (
    <div className={cn('wr-rise', className)} style={{ animationDelay: `${delay}ms`, ...style }}>
      {children}
    </div>
  );
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts from 0 up to `value` when the slide opens. */
export function useCountUp(value: number, ms = 1400, delay = 250): number {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  useEffect(() => {
    if (reducedMotion()) return setShown(value);
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - start) / ms));
      setShown(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms, delay]);
  return shown;
}
