import { useState } from 'react';
import { Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fullPhoto } from '@/lib/lectio/lectio.js';
import { useCachedPhoto } from '@/lib/photo-cache';
import { useSeen } from '@/lib/use-seen';

const palette = ['bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300', 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300', 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300', 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300', 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300', 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300', 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'];
export const hash = (s: string) => Array.from(s).reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
export const initials = (name = '') => name.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean).map((p, i, a) => (i === 0 || i === a.length - 1 ? p[0] : '')).join('').toUpperCase().slice(0, 2) || '?';

/**
 * A person's photo, or their initials. Photos come from the week-long photo
 * cache and are only fetched once the avatar is on screen. With a photo it is
 * a button that opens the picture large; pass `zoom={false}` where the avatar
 * sits inside another control whose click means something else.
 */
export function Avatar({ name, src, size = 32, className, zoom = true }: { name: string; src?: string | null; size?: number; className?: string; zoom?: boolean }) {
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState(false);
  const [ref, seen] = useSeen<HTMLSpanElement>();
  // Lectio's thumbnail is 36×48 and blurs on sharp screens; its largest (180×240,
  // ~10 kB) is also what the viewer shows, so one download serves both.
  const wanted = src ? (size >= 24 ? (fullPhoto(src) as string) : src) : null;
  const photo = useCachedPhoto(wanted, seen);
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.38) };

  if (!src || broken || photo.failed) {
    return (
      <span ref={ref} aria-hidden style={style} className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', palette[Math.abs(hash(name)) % palette.length], className)}>
        {initials(name)}
      </span>
    );
  }
  if (!photo.src) return <span ref={ref} aria-hidden style={style} className={cn('inline-block shrink-0 placeholder-pulse rounded-full bg-surface-3 ring-1 ring-border', className)} />;

  const img = <img src={photo.src} alt="" decoding="async" style={style} onError={() => setBroken(true)} className={cn('shrink-0 rounded-full bg-surface-3 object-cover ring-1 ring-border', !zoom && className)} />;
  if (!zoom) return img;
  return (
    <>
      <button
        type="button"
        // Avatars often sit inside links and rows: the click is ours, not theirs.
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label={name ? `Vis billede af ${name} i stor størrelse` : 'Vis billedet i stor størrelse'}
        title="Vis billedet stort"
        className={cn('shrink-0 cursor-zoom-in rounded-full transition-[filter,transform] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-95', className)}
        style={{ width: size, height: size }}
      >
        {img}
      </button>
      <PhotoViewer open={open} onOpenChange={setOpen} src={src} name={name} />
    </>
  );
}

/** A Lectio photo at full size (180×240, shown up to twice that) over a dimmed page. Click anywhere or Esc to close. */
export function PhotoViewer({ open, onOpenChange, src, name }: { open: boolean; onOpenChange: (open: boolean) => void; src: string; name: string }) {
  const photo = useCachedPhoto(fullPhoto(src) as string, open);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm animate-fade" />
        <Dialog.Content
          aria-describedby={undefined}
          onClick={(e) => (e.stopPropagation(), onOpenChange(false))}
          className="fixed inset-0 z-50 flex cursor-zoom-out flex-col items-center justify-center gap-3 p-4 outline-none sm:p-8 mobile:pt-[calc(var(--chrome-top)+1rem)] mobile:pb-[calc(var(--chrome-bottom)+1rem)]"
        >
          {photo.src ? (
            <img src={photo.src} alt={name ? `Billede af ${name}` : ''} className="h-[min(70vh,480px)] w-auto max-w-[92vw] rounded-2xl bg-surface-3 object-contain shadow-pop animate-pop mobile:h-[min(calc(var(--page-height)-7rem),480px)]" />
          ) : (
            <div className={cn('flex aspect-[3/4] h-[min(70vh,480px)] max-w-[92vw] items-center justify-center rounded-2xl bg-white/10 text-[13px] text-white/80', !photo.failed && 'placeholder-pulse')}>
              {photo.failed && 'Billedet kunne ikke hentes'}
            </div>
          )}
          <Dialog.Title className={cn('max-w-[92vw] truncate text-[15px] font-semibold text-white', !name && 'sr-only')}>{name || 'Billede'}</Dialog.Title>
          <Dialog.Close
            aria-label="Luk"
            className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white mobile:top-[calc(var(--chrome-top)+0.75rem)] mobile:size-11"
          >
            <X className="size-5" />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
