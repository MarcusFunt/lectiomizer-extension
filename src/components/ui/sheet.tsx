// A panel that slides up from the bottom of the screen: the phone's popout for
// details that shouldn't take room on the page (the schedule's day notes …).
// Its header is a handle: drag it down (or flick it) to put the sheet away.
import { useRef, type PointerEvent, type ReactNode } from 'react';
import { prefersReducedMotion } from '@/lib/motion';
import { Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './button';

/** Past this share of its height, or this fast (px/ms), a drag dismisses the sheet. */
const DISMISS_SHARE = 0.3;
const DISMISS_VELOCITY = 0.11;

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; t: number; dy: number } | null>(null);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // One finger at a time, and not when the press starts on the close button.
    if (drag.current || (e.target as Element).closest('button')) return;
    drag.current = { id: e.pointerId, y: e.clientY, t: performance.now(), dy: 0 };
    // Keep getting the moves when the finger leaves the header (a pointer already gone can't be captured).
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const el = ref.current;
    if (el) el.style.transition = 'none';
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || d.id !== e.pointerId || !el) return;
    const raw = e.clientY - d.y;
    // Down follows the finger; up gives a little, with growing resistance, instead of a hard stop.
    d.dy = raw > 0 ? raw : prefersReducedMotion() ? 0 : -8 * (1 - Math.exp(raw / 60));
    el.style.transform = `translateY(${d.dy}px)`;
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || d.id !== e.pointerId || !el) return;
    drag.current = null;
    const velocity = d.dy / Math.max(1, performance.now() - d.t);
    if (d.dy > el.offsetHeight * DISMISS_SHARE || (d.dy > 12 && velocity > DISMISS_VELOCITY)) {
      // The exit animation (app.css: sheet-down) takes it from here, from where the finger left it.
      el.style.transition = '';
      onOpenChange(false);
      return;
    }
    el.style.transition = prefersReducedMotion() ? '' : 'transform 200ms var(--ease-drawer)';
    el.style.transform = '';
  };

  const onPointerCancel = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    const el = ref.current;
    if (!el) return;
    el.style.transition = prefersReducedMotion() ? '' : 'transform 200ms var(--ease-drawer)';
    el.style.transform = '';
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 animate-fade" />
        <Dialog.Content
          ref={ref}
          {...(!description && { 'aria-describedby': undefined })}
          // Focus the sheet, not its close button: a ring on ✕ the moment it opens reads as a selection.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            ref.current?.focus();
          }}
          className={cn(
            // Floats above the phone app's bottom bar (--chrome-bottom) and clear of the side insets.
            'fixed inset-x-2 bottom-[calc(var(--chrome-bottom)+0.5rem)] z-50 mx-auto flex max-h-[min(75dvh,calc(var(--page-height)-2rem))] max-w-[560px] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-pop outline-none',
            'data-[state=open]:animate-[sheet-up_260ms_var(--ease-drawer)] data-[state=closed]:animate-[sheet-down_160ms_var(--ease-out)_forwards]',
            'motion-reduce:data-[state=open]:animate-fade motion-reduce:data-[state=closed]:animate-[fade-out_140ms_forwards]',
            className,
          )}
        >
          <div
            className="relative flex touch-none items-start gap-2 border-b border-border pt-3.5 pr-2 pb-3 pl-4 select-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
          >
            <span aria-hidden className="absolute top-1.5 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-border-strong" />
            <div className="min-w-0 flex-1 pt-1">
              <Dialog.Title className="text-[16px] font-semibold tracking-[-0.01em]">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-0.5 text-[13px] text-fg-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Luk">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
