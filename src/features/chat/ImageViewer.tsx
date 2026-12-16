// An attached image at full size over a dimmed page, like the photo viewer in
// avatar.tsx. Click beside the image or press Esc to close; arrows (buttons or
// keys) step through the images of the same message.
import { useEffect, useState } from 'react';
import { Dialog } from 'radix-ui';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { loadImage } from '@/lib/agent/account';
import { cn } from '@/lib/cn';

export interface ViewerImage {
  /** Always there: the small preview, shown until (or instead of) the big copy. */
  thumb: string;
  /** The big copy when it's at hand (the composer). */
  full?: string;
  /** Where the big copy is saved (a sent message); it may have been pruned. */
  key?: string;
}

// Big copies already read, so a message's image doesn't flash its preview on every render.
// Capped like the saved copies (account.ts KEEP_IMAGES), so a long session doesn't hold every photo.
const cache = new Map<string, string | null>();
const CACHE_SIZE = 24;
const remember = (key: string, src: string | null) => {
  cache.set(key, src);
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
};

/** A saved big copy (account.ts saveImages); undefined while it loads or when it was pruned. */
export function useSavedImage(key: string | undefined) {
  const [, rerender] = useState(0);
  useEffect(() => {
    if (!key || cache.has(key)) return;
    let live = true;
    loadImage(key).then(
      (src) => remember(key, src),
      () => remember(key, null),
    ).then(() => live && rerender((n) => n + 1));
    return () => {
      live = false;
    };
  }, [key]);
  return (key && cache.get(key)) || undefined;
}

const arrow =
  'absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white mobile:size-11';

export function ImageViewer({ images, index, onIndexChange }: { images: ViewerImage[]; index: number | null; onIndexChange: (index: number | null) => void }) {
  const image = index === null ? null : images[index];
  const src = useSavedImage(image?.full ? undefined : image?.key) || image?.full || image?.thumb;
  const many = images.length > 1;
  const step = (by: number) => index !== null && onIndexChange((index + by + images.length) % images.length);

  return (
    <Dialog.Root open={index !== null} onOpenChange={(open) => !open && onIndexChange(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm animate-fade" />
        <Dialog.Content
          aria-describedby={undefined}
          onClick={(e) => e.target === e.currentTarget && onIndexChange(null)}
          onKeyDown={(e) => {
            if (!many) return;
            if (e.key === 'ArrowRight') step(1);
            else if (e.key === 'ArrowLeft') step(-1);
          }}
          className="fixed inset-0 z-50 flex cursor-zoom-out flex-col items-center justify-center gap-3 p-4 outline-none sm:p-12 mobile:pt-[calc(var(--chrome-top)+3.5rem)] mobile:pb-[calc(var(--chrome-bottom)+1rem)]"
        >
          <Dialog.Title className="sr-only">Vedhæftet billede</Dialog.Title>
          {src && (
            <img
              src={src}
              alt={many && index !== null ? `Billede ${index + 1} af ${images.length}` : 'Vedhæftet billede'}
              className={cn('min-h-0 max-w-full cursor-default', many ? 'max-h-[calc(100%-2rem)]' : 'max-h-full', ' rounded-xl object-contain shadow-pop animate-pop')}
            />
          )}
          {many && index !== null && <p className="text-[13px] text-white/70">{index + 1} af {images.length}</p>}
          {many && (
            <>
              <button type="button" aria-label="Forrige billede" className={cn(arrow, 'left-3 sm:left-4')} onClick={() => step(-1)}>
                <ChevronLeft className="size-5" />
              </button>
              <button type="button" aria-label="Næste billede" className={cn(arrow, 'right-3 sm:right-4')} onClick={() => step(1)}>
                <ChevronRight className="size-5" />
              </button>
            </>
          )}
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
