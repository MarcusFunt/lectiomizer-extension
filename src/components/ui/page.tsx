import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { usePageBar } from '@/app/page-bar';

// For pages without a PageHeader: usePageBar({ title }) puts their title in the phone app's top bar.
export { usePageBar, type BarAction, type PageBar } from '@/app/page-bar';

export function Page({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  // In the phone app the top bar sits right above, so the page starts closer to the edge.
  const padding = isMobile ? 'px-4 py-4 fold:px-6 fold:py-5' : 'px-4 py-6 sm:px-8 sm:py-8';
  return <div className={cn('page-enter mx-auto w-full', padding, wide ? 'max-w-[1400px]' : 'max-w-[1100px]', className)}>{children}</div>;
}

/**
 * A page's heading. In the phone app a plain-text title moves to the top bar (and is
 * left out here, so it isn't shown twice); the rest stays as a compact line under the bar.
 */
export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  const text = typeof title === 'string' ? title : undefined;
  usePageBar({ title: text });
  const inBar = isMobile && text != null;
  if (inBar && !description && !actions && !eyebrow) return null;
  return (
    <header data-tour="header" className={cn('flex flex-wrap justify-between', inBar ? 'items-center' : 'items-end', isMobile ? 'mb-4 gap-3' : 'mb-6 gap-4')}>
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5 flex items-center gap-2 text-[12.5px] font-medium text-fg-muted"><span aria-hidden className="h-1 w-5 rounded-full bg-linear-to-r from-accent to-secondary" />{eyebrow}</div>}
        {!inBar && <h1 className={cn('view-enter font-semibold tracking-[-0.025em] text-fg', isMobile ? 'text-[22px]' : 'text-[26px]', 'leading-tight')}>{title}</h1>}
        {description && <p className={cn('text-[14px] text-fg-muted', !inBar && 'mt-1')}>{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
