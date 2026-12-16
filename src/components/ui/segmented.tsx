import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';
import { inverseTransform, prefersReducedMotion } from '@/lib/motion';

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: React.ReactNode; count?: number }>; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const position = useRef('');
  const animation = useRef<Animation | null>(null);
  const [focusIndex, setFocusIndex] = useState<number | null>(null);
  const selectedIndex = options.findIndex((option) => option.value === value);

  const measure = useCallback((play: boolean) => {
    const host = root.current;
    const indicator = thumb.current;
    const selected = host?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]');
    if (!host || !indicator || !selected) return;
    const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = selected;
    const next = `${left},${top},${width},${height}`;
    if (position.current === next || !width || !height) return;
    // Read the visible position before cancelling an interrupted transition.
    const from = position.current ? indicator.getBoundingClientRect() : null;
    animation.current?.cancel();
    animation.current = null;
    Object.assign(indicator.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, visibility: 'visible' });
    position.current = next;
    if (!play || !from || prefersReducedMotion() || !indicator.animate) return;
    const transform = inverseTransform(from, indicator.getBoundingClientRect());
    if (transform) {
      const easing = getComputedStyle(host).getPropertyValue('--ease-out').trim() || 'ease-out';
      // Width and height change once. Only the transform runs on animation frames.
      animation.current = indicator.animate([{ transform }, { transform: 'none' }], { duration: 180, easing });
    }
  }, []);

  useLayoutEffect(() => { measure(true); }, [value, options.length, measure]);
  useLayoutEffect(() => {
    const host = root.current;
    if (!host) return;
    const media = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const reduce = () => { if (media?.matches) animation.current?.cancel(); };
    media?.addEventListener('change', reduce);
    // Resizing should reposition the indicator immediately.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => measure(false));
    observer?.observe(host);
    host.querySelectorAll('[role="tab"]').forEach((el) => observer?.observe(el));
    return () => {
      observer?.disconnect();
      media?.removeEventListener('change', reduce);
    };
  }, [options.length, measure]);
  useLayoutEffect(() => () => { animation.current?.cancel(); }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % options.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    else return;
    event.preventDefault();
    // Manual activation keeps expensive views from loading while browsing options.
    root.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div ref={root} role="tablist" aria-label="Valgmuligheder" aria-orientation="horizontal"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusIndex(null); }}
      className={cn('relative inline-flex items-center gap-0.5 rounded-lg bg-surface-3/70 p-0.5 mobile:rounded-xl', className)}>
      <span ref={thumb} aria-hidden className="segmented-thumb pointer-events-none absolute rounded-md bg-surface shadow-card ring-1 ring-border mobile:rounded-[10px]" />
      {options.map((o, index) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={(focusIndex ?? selectedIndex) === index ? 0 : -1}
            onFocus={() => setFocusIndex(index)}
            onKeyDown={(event) => onKeyDown(event, index)}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors mobile:h-10 mobile:text-[14.5px]',
              on ? 'text-fg' : 'text-fg-muted hover:text-fg',
            )}
          >
            {o.label}
            {o.count != null && <span className={cn('tabular-nums text-[11.5px]', on ? 'text-fg-muted' : 'text-fg-subtle')}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
