// The phone app's frame around every page: a tab bar at the bottom, a top bar with
// the page's title, and – unfolded, in Mere – the menu beside the page. The bars are
// native inside the app and drawn here in a browser; both get the same instructions.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Navigate, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useIsFetching } from '@tanstack/react-query';
import { cn } from '@/lib/cn';
import { useSettings } from '@/lib/settings';
import { send, useNotices } from '@/lib/sync/hooks';
import { useReloadOnTermChange } from '@/lib/lectio/useTerm';
import { isNativeApp, nativePlatform } from '@/mobile/plugins';
import { MoreMenu } from '@/features/more/MoreMenu';
import { OfflineBanner } from '../OfflineBanner';
import { usePageBarValue } from '../page-bar';
import { PastTermBanner } from '../YearSwitcher';
import type { BarsProps, ShellAction } from './bars';
import { navAt, runNav } from './nav-store';
import { NativeBars } from './NativeBars';
import { ShellContext } from './shell-context';
import { backTarget, currentEntry, goBack, isFullScreen, routeTitle, selectTab, systemBack, TABS } from './tabs';
import { PageTitle, WebBars } from './WebBars';

const Bars = isNativeApp ? NativeBars : WebBars;

/**
 * No top bar on iOS (and in a browser, which stands in for it): it cost a band of the screen
 * on every page, and its scroll-edge effects behaved oddly over the web view. The page's title,
 * back button and buttons head the page instead (PageTitle). Android keeps its Material bar.
 */
const TOP_BAR = nativePlatform === 'android';

/**
 * Wide enough for the Mere menu beside the page: the width at which the extension
 * shows its sidebar, so every page already copes with losing that much of the window.
 * A foldable's inner screen in landscape; in portrait it is a few points short.
 */
const SPLIT = '(min-width: 48rem)';
const subscribeSplit = (onChange: () => void) => {
  const media = matchMedia(SPLIT);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

/**
 * Each page in a tab's stack keeps its scroll position: a new page starts at the
 * top, going back or switching tabs returns to where the page was left.
 */
function useScrollMemory(pageId: number | undefined) {
  const positions = useRef(new Map<number, number>());
  const shown = useRef(pageId);
  const restoring = useRef(false);
  useEffect(() => {
    const onScroll = () => {
      if (!restoring.current && shown.current != null) positions.current.set(shown.current, window.scrollY);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useLayoutEffect(() => {
    if (pageId === shown.current) return;
    shown.current = pageId;
    const target = (pageId != null && positions.current.get(pageId)) || 0;
    window.scrollTo(0, target);
    if (window.scrollY >= target - 1) return;
    // The page isn't tall enough yet (still loading): follow it as it grows, until the student touches the screen.
    restoring.current = true;
    const stop = () => {
      restoring.current = false;
      observer.disconnect();
      clearTimeout(timeout);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('wheel', stop);
    };
    const observer = new ResizeObserver(() => {
      window.scrollTo(0, target);
      if (window.scrollY >= target - 1) stop();
    });
    observer.observe(document.body);
    const timeout = setTimeout(stop, 2000);
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('wheel', stop, { passive: true });
    return stop;
  }, [pageId]);
}

function Progress() {
  const fetching = useIsFetching();
  return (
    <div aria-hidden className={cn('pointer-events-none fixed inset-x-0 top-[var(--chrome-top)] z-40 h-0.5 overflow-hidden transition-opacity duration-300', fetching ? 'opacity-100' : 'opacity-0')}>
      <div className="h-full w-1/3 animate-[progress_1.1s_ease-in-out_infinite] bg-accent" />
      <style>{'@keyframes progress{0%{transform:translateX(-100%)}100%{transform:translateX(400%)}}'}</style>
    </div>
  );
}

export function MobileShell() {
  const { settings } = useSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const nav = navAt(location.key);
  const split = useSyncExternalStore(subscribeSplit, () => matchMedia(SPLIT).matches);
  const page = usePageBarValue();
  const { unread } = useNotices();
  const fullScreen = isFullScreen(location.pathname);

  useReloadOnTermChange();
  // Opening the app checks Lectio for news (the extension does the same when its tab opens).
  useEffect(() => {
    send({ type: 'check-on-open' }).catch(() => {});
  }, []);
  useScrollMemory(currentEntry(nav)?.id);
  // A tapped system notification without a page of its own opens the app on #/?notifications=1
  // (src/mobile/service.ts): show the list instead, which also takes the query out of the address.
  const toNotifications = params.has('notifications') && location.pathname !== '/notifications';

  const count = unread > 99 ? '99+' : unread ? String(unread) : '';
  const standard: ShellAction[] = [
    { id: 'search', icon: 'search', label: 'Søg', onSelect: () => navigate('/search') },
    { id: 'notifications', icon: 'bell', label: 'Notifikationer', badge: count, onSelect: () => navigate('/notifications') },
  ];
  // Android's back button also leads from another tab to the first one before it leaves the app.
  const back = nativePlatform === 'android' ? systemBack : goBack;
  const bars: BarsProps = {
    // The bell can't carry a count in a native top bar, so Mere – where the notifications live – does.
    tabs: TABS.map((tab) => ({ id: tab.id, title: tab.title, badge: tab.id === 'more' ? count : '' })),
    selected: nav.tab,
    title: page.title ?? routeTitle(location.pathname),
    canGoBack: backTarget(nav, split) != null,
    canSystemBack: back(nav, split) != null,
    actions: page.actions ?? standard,
    tabBar: !fullScreen,
    topBar: TOP_BAR && !fullScreen,
    theme: settings.theme,
    onTab: (id) => runNav(selectTab(nav, id)),
    onBack: () => runNav(back(nav, split)),
  };
  const pane = split && nav.tab === 'more' && !fullScreen;

  return (
    <ShellContext value={{ nav, split }}>
      <Bars {...bars} />
      {/* Without a top bar the page scrolls up under the status bar: keep the clock readable. */}
      {!TOP_BAR && !fullScreen && <div aria-hidden className="fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-bg/85 backdrop-blur-md print:hidden" />}
      <Progress />
      {/* Folding and unfolding only adds or removes the menu: <main> and the page in it stay mounted. */}
      <div className="flex pt-[var(--chrome-top)] pr-[env(safe-area-inset-right)] pb-[var(--chrome-bottom)] pl-[env(safe-area-inset-left)]">
        {pane && (
          <aside key="menu" aria-label="Mere" className="sticky top-[var(--chrome-top)] h-[var(--page-height)] w-[17.5rem] shrink-0 overflow-y-auto overscroll-contain border-r border-border bg-surface-2/60">
            <MoreMenu pane />
          </aside>
        )}
        <main key="page" className="min-h-[var(--page-height)] min-w-0 flex-1">
          {!TOP_BAR && !fullScreen && <PageTitle title={bars.title} canGoBack={bars.canGoBack} actions={bars.actions} heading={page.heading !== false} onBack={bars.onBack} />}
          <OfflineBanner />
          <PastTermBanner />
          {toNotifications ? <Navigate to="/notifications" replace /> : <Outlet />}
        </main>
      </div>
    </ShellContext>
  );
}
