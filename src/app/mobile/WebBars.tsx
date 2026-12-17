// The bars drawn by the web: `npm run dev:mobile` in a browser, and the fallback
// should the app ever run without its native shell. Same behaviour as NativeBars.
import { useLayoutEffect, useRef } from 'react';
import { Bell, BookOpen, CalendarDays, ChevronLeft, Ellipsis, Plus, RefreshCw, Search, Settings, Share, Sparkles, X, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { platformHost } from '@/lib/platform';
import type { BarIcon } from '../page-bar';
import type { BarsProps } from './bars';
import type { TabId } from './tabs';

const TAB_ICONS: Record<TabId, LucideIcon> = { schedule: CalendarDays, homework: BookOpen, assistant: Sparkles, more: Ellipsis };
const ACTION_ICONS: Record<BarIcon, LucideIcon> = { search: Search, bell: Bell, settings: Settings, share: Share, refresh: RefreshCw, add: Plus, close: X };

// Fixed heights in px (not the spacing scale): "Kompakt" density must not shrink the tap targets.
const TOP = 48;
const BOTTOM = 56;
const tap = 'flex size-[44px] shrink-0 items-center justify-center rounded-full text-fg-muted transition-[background,transform] duration-150 active:scale-95 active:bg-surface-3/70';

export function WebBars({ tabs, selected, title, canGoBack, actions, tabBar, topBar, onTab, onBack }: BarsProps) {
  // app.css adds these to the safe area for --chrome-top/--chrome-bottom, which is what pages lay themselves out by.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--bar-top', `${topBar ? TOP : 0}px`);
    root.style.setProperty('--bar-bottom', `${tabBar ? BOTTOM : 0}px`);
    return () => {
      root.style.removeProperty('--bar-top');
      root.style.removeProperty('--bar-bottom');
    };
  }, [topBar, tabBar]);

  return (
    <>
      {topBar && (
        <header className="fixed inset-x-0 top-0 z-40 border-b border-border bg-bg/80 pt-[env(safe-area-inset-top)] backdrop-blur-md select-none print:hidden">
          <div className="flex items-center pr-[max(env(safe-area-inset-right),4px)] pl-[max(env(safe-area-inset-left),4px)]" style={{ height: TOP }}>
            {canGoBack ? (
              <button type="button" aria-label="Tilbage" onClick={onBack} className={cn(tap, 'text-fg')}>
                <ChevronLeft className="size-[24px]" strokeWidth={2} />
              </button>
            ) : (
              <span className="w-3" />
            )}
            <h1 key={title} className="view-enter min-w-0 flex-1 truncate text-[17px] font-semibold tracking-[-0.02em] text-fg">{title}</h1>
            {actions.map((action) => {
              const Icon = ACTION_ICONS[action.icon];
              return (
                <button key={action.id} type="button" aria-label={action.badge ? `${action.label}, ${action.badge}` : action.label} onClick={action.onSelect} className={cn(tap, 'relative')}>
                  <Icon className="size-[21px]" strokeWidth={1.9} />
                  {action.badge && <Badge className="absolute top-1.5 right-1">{action.badge}</Badge>}
                </button>
              );
            })}
          </div>
        </header>
      )}
      {tabBar && (
        <nav aria-label="Faner" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-bg/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-md select-none print:hidden">
          {/* Unfolded, the tabs stay together in the middle instead of drifting to the corners. */}
          <div className="mx-auto flex max-w-[34rem] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]" style={{ height: BOTTOM }}>
            {tabs.map((tab) => {
              const Icon = TAB_ICONS[tab.id];
              const active = tab.id === selected;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  aria-label={tab.badge ? `${tab.title}, ${tab.badge} nye` : undefined}
                  onClick={() => {
                    if (!active) platformHost()?.haptic('selection');
                    onTab(tab.id);
                  }}
                  className="mobile-tab group flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px]"
                >
                  <span className="mobile-tab-icon relative transition-transform duration-150 group-active:scale-90">
                    <Icon className={cn('size-[23px] transition-colors', active ? 'text-accent' : 'text-fg-subtle')} strokeWidth={active ? 2.2 : 1.9} />
                    {tab.badge && <Badge className="absolute -top-2.5 left-[17px]">{tab.badge}</Badge>}
                  </span>
                  <span className={cn('max-w-full truncate px-1 text-[10.5px] leading-none transition-colors', active ? 'font-semibold text-fg' : 'font-medium text-fg-muted')}>{tab.title}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
}

function Badge({ children, className }: { children: string; className?: string }) {
  return <span className={cn('flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] leading-none font-semibold text-accent-fg tabular-nums ring-2 ring-bg', className)}>{children}</span>;
}

/**
 * Where the top bar is left out (iOS: it took room and the system bar's scroll effects fought
 * the page), its content heads the page instead and scrolls away with it: back, title, buttons.
 * `heading: false` pages (usePageBar) keep only the back button.
 */
export function PageTitle({ title, canGoBack, actions, heading, onBack }: Pick<BarsProps, 'title' | 'canGoBack' | 'actions' | 'onBack'> & { heading: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const shown = heading || canGoBack;
  // Pages that fill the screen (the chat: fillHeight) leave this much room for it.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const el = ref.current;
    if (!el) {
      root.style.removeProperty('--page-title');
      return;
    }
    const observer = new ResizeObserver(() => root.style.setProperty('--page-title', `${el.offsetHeight}px`));
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--page-title');
    };
  }, [shown]);
  if (!shown) return null;
  return (
    <header ref={ref} className="flex items-center gap-1 pt-1.5 pr-[max(env(safe-area-inset-right),6px)] pl-[max(env(safe-area-inset-left),6px)] select-none print:hidden fold:pr-3 fold:pl-3">
      {canGoBack ? (
        <button type="button" aria-label="Tilbage" onClick={onBack} className={cn(tap, 'text-accent')}>
          <ChevronLeft className="size-[26px]" strokeWidth={2.2} />
        </button>
      ) : (
        <span className="w-2.5" />
      )}
      {heading && <h1 key={title} className={cn('view-enter min-w-0 flex-1 truncate font-bold tracking-[-0.03em] text-fg', canGoBack ? 'text-[22px]' : 'text-[28px]')}>{title}</h1>}
      {heading &&
        actions.map((action) => {
          const Icon = ACTION_ICONS[action.icon];
          return (
            <button key={action.id} type="button" aria-label={action.badge ? `${action.label}, ${action.badge}` : action.label} onClick={action.onSelect} className={cn(tap, 'relative')}>
              <Icon className="size-[21px]" strokeWidth={1.9} />
              {action.badge && <Badge className="absolute top-1.5 right-1">{action.badge}</Badge>}
            </button>
          );
        })}
    </header>
  );
}
