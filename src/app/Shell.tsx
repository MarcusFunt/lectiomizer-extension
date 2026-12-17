import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Collapsible, Dialog } from 'radix-ui';
import { ChevronDown, ExternalLink, House, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings, Sun, SunMoon, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { shortcut } from '@/lib/platform';
import { useSettings } from '@/lib/settings';
import { originalLectioUrl } from '@/lib/takeover';
import { Button } from '@/components/ui/button';
import { FetchProgress } from '@/components/ui/fetch-progress';
import { useRouteIntent } from './route-preload';
import { CommandPalette } from './CommandPalette';
import { UserBadge } from './UserBadge';
import { NotificationBell } from './NotificationCenter';
import { send } from '@/lib/sync/hooks';
import { useReloadOnTermChange } from '@/lib/lectio/useTerm';
import { PastTermBanner, YearSelect } from './YearSwitcher';
import { OfflineBanner } from './OfflineBanner';
import { Tour } from './Tour';
import { WhatsNew } from '@/features/whatsnew/WhatsNew';
import { RatePrompt } from '@/features/rate/RatePrompt';
import { NAV, NAV_SCHOOL, NAV_STUDY } from './nav-items';

function NavItem({ to, label, icon: Icon, end, collapsed, onNavigate }: { to: string; label: string; icon: typeof House; end?: boolean; collapsed: boolean; onNavigate?: () => void }) {
  const intent = useRouteIntent(to);
  return (
    <NavLink
      {...intent}
      to={to}
      end={end}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      data-tour={to === '/chat' ? 'nav-chat' : undefined}
      className={({ isActive }) =>
        cn(
          'nav-item group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors',
          collapsed && 'justify-center px-0',
          isActive ? 'bg-linear-to-r from-accent-soft to-secondary-soft text-accent-soft-fg ring-1 ring-accent/15' : 'text-fg-muted hover:bg-surface-3/60 hover:text-fg',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('nav-icon size-[18px] shrink-0', isActive ? 'text-accent' : 'text-fg-subtle group-hover:text-secondary')} strokeWidth={isActive ? 2.2 : 1.9} />
          {!collapsed && <span className="truncate">{label}</span>}
        </>
      )}
    </NavLink>
  );
}

type NavEntry = { to: string; label: string; icon: typeof House };

/**
 * A foldable group of pages ("Studie", "Skolen"). Folded by default so the menu fits
 * smaller windows; the group holding the current page is always shown.
 */
function NavGroup({ id, label, items, collapsed, onNavigate }: { id: 'study' | 'school'; label: string; items: readonly NavEntry[]; collapsed: boolean; onNavigate?: () => void }) {
  const { settings, update } = useSettings();
  const { pathname } = useLocation();
  const active = items.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
  const [override, setOverride] = useState<{ path: string; open: boolean } | null>(null);
  useEffect(() => { setOverride(null); }, [pathname]);
  const shown = override?.path === pathname ? override.open : !!settings.navOpen?.[id] || active;
  const toggle = (open: boolean) => {
    setOverride({ path: pathname, open });
    update({ navOpen: { ...settings.navOpen, [id]: open } });
  };
  return (
    <Collapsible.Root open={shown} onOpenChange={toggle}>
      <Collapsible.Trigger asChild>
        <button
          type="button"
          title={collapsed ? label : undefined}
          aria-label={collapsed ? label : undefined}
          className={cn(
            'mt-2 flex h-8 w-full items-center rounded-lg text-[11.5px] font-medium tracking-wide text-fg-subtle uppercase transition-colors hover:bg-surface-3/60 hover:text-fg-muted',
            collapsed ? 'justify-center border-t border-border' : 'justify-between px-2.5',
          )}
        >
          {!collapsed && label}
          <ChevronDown className={cn('size-3.5 transition-transform', !shown && '-rotate-90')} />
        </button>
      </Collapsible.Trigger>
      <Collapsible.Content className="nav-group-content" inert={!shown}>
        <div className="space-y-0.5 pt-0.5">
          {items.map(({ to, label: text, icon }) => <NavItem key={to} to={to} label={text} icon={icon} collapsed={collapsed} onNavigate={onNavigate} />)}
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img
        src="/icon/brand.svg"
        alt={compact ? 'Lectiomizer' : ''}
        className="-m-1 size-10 shrink-0"
        width={40}
        height={40}
      />
      {!compact && <span className="text-[15px] font-semibold tracking-[-0.02em]">Lectiomizer</span>}
    </div>
  );
}

function ThemeToggle() {
  const { settings, update } = useSettings();
  const next = { system: 'light', light: 'dark', dark: 'system' } as const;
  const Icon = { system: SunMoon, light: Sun, dark: Moon }[settings.theme];
  const label = { system: 'System', light: 'Lyst', dark: 'Mørkt' }[settings.theme];
  return (
    <Button variant="ghost" size="icon" title={`Tema: ${label}`} aria-label={`Tema: ${label}`} onClick={() => update({ theme: next[settings.theme] })}>
      <Icon />
    </Button>
  );
}

function SidebarContent({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { settings } = useSettings();
  return (
    <>
      {/* Collapsed, a scrollbar would take its width from the narrow column and push the icons off centre. */}
      <nav className={cn('min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-2', collapsed && '[scrollbar-width:none]')} aria-label="Hovedmenu">
        <div data-tour="nav" className="space-y-0.5">
          {NAV.map(({ to, label, icon, ...rest }) => (
            <NavItem key={to} to={to} label={label} icon={icon} end={'end' in rest} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
        </div>
        <div data-tour="groups" className="space-y-0.5">
          <NavGroup id="study" label="Studie" items={NAV_STUDY} collapsed={collapsed} onNavigate={onNavigate} />
          <NavGroup id="school" label="Skolen" items={NAV_SCHOOL} collapsed={collapsed} onNavigate={onNavigate} />
        </div>
      </nav>
      <div className="shrink-0 space-y-0.5 border-t border-border px-3 pt-2 pb-3">
        <YearSelect collapsed={collapsed} />
        <NavLink
          to="/settings"
          onClick={onNavigate}
          data-tour="settings"
          title={collapsed ? 'Indstillinger' : undefined}
          className={({ isActive }) =>
            cn('flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13px] transition-colors', collapsed && 'justify-center px-0', isActive ? 'bg-linear-to-r from-accent-soft to-secondary-soft text-accent-soft-fg ring-1 ring-accent/15' : 'text-fg-subtle hover:bg-surface-3/60 hover:text-fg')
          }
        >
          <Settings className="size-4 shrink-0" />
          {!collapsed && <span className="truncate">Indstillinger</span>}
        </NavLink>
        {settings.school && (
          <a
            href={originalLectioUrl(settings.school.id)}
            target="_blank"
            rel="noreferrer"
            title="Åbn den originale Lectio"
            className={cn('flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13px] text-fg-subtle hover:bg-surface-3/60 hover:text-fg', collapsed && 'justify-center px-0')}
          >
            <ExternalLink className="size-4 shrink-0" />
            {!collapsed && <span className="truncate">Original Lectio</span>}
          </a>
        )}
        <div className={cn('flex items-center gap-1', collapsed && 'flex-col')}>
          <div className="min-w-0 flex-1">
            <UserBadge collapsed={collapsed} onNavigate={onNavigate} />
          </div>
          <ThemeToggle />
        </div>
      </div>
    </>
  );
}

export function Shell({ children }: { children?: ReactNode }) {
  const { settings, update } = useSettings();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const mainContent = useRef<HTMLElement>(null);
  const navigatingFromMenu = useRef(false);
  const location = useLocation();
  const navigate = useNavigate();
  const collapsed = settings.sidebarCollapsed;

  useEffect(() => setMobileOpen(false), [location.pathname]);
  useEffect(() => {
    if (!mobileOpen || typeof matchMedia !== 'function') return;
    const desktop = matchMedia('(min-width: 48rem)');
    const closeOnDesktop = () => { if (desktop.matches) setMobileOpen(false); };
    closeOnDesktop();
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [mobileOpen]);
  useReloadOnTermChange();
  // Opening or reloading the app checks Lectio immediately when checkOnOpen is enabled (otherwise only if due).
  useEffect(() => {
    send({ type: 'check-on-open' }).catch(() => {});
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (mobileOpen) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
      const target = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable) return;
      const shortcut = { '1': '/', '2': '/schedule', '3': '/assignments', '4': '/messages', '5': '/grades', '6': '/absence', '7': '/students', '8': '/teachers', '9': '/rooms', '0': '/chat' }[e.key];
      if (shortcut) navigate(shortcut);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, mobileOpen]);

  return (
    <div className="flex min-h-dvh">
      <FetchProgress />
      {/* Desktop sidebar */}
      <aside className={cn('sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface-2 bg-linear-to-b from-accent-soft/35 to-surface-2 transition-[width] duration-200 md:flex', collapsed ? 'w-[68px]' : 'w-[232px]')}>
        <div className={cn('relative flex h-16 items-center px-4 after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-linear-to-r after:from-accent/70 after:via-secondary/60 after:to-transparent', collapsed ? 'justify-center' : 'justify-between')}>
          <Logo compact={collapsed} />
          {!collapsed && (
            <div className="flex items-center gap-0.5">
              <NotificationBell />
              <Button variant="ghost" size="icon-sm" aria-label="Skjul sidepanel" onClick={() => update({ sidebarCollapsed: true })}>
                <PanelLeftClose />
              </Button>
            </div>
          )}
        </div>
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            data-tour="search"
            className={cn('flex h-9 w-full items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-fg-subtle shadow-card transition-colors hover:border-border-strong hover:text-fg-muted', collapsed && 'justify-center px-0')}
            aria-label="Søg"
          >
            <Search className="size-4 shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1 text-left">Søg…</span>
                <kbd className="rounded border border-border bg-surface-2 px-1.5 font-sans text-[11px] text-fg-subtle">{shortcut('K')}</kbd>
              </>
            )}
          </button>
        </div>
        {collapsed && (
          <div className="flex justify-center pb-2">
            <NotificationBell collapsed />
          </div>
        )}
        <SidebarContent collapsed={collapsed} />
        {collapsed && (
          <div className="flex justify-center pb-3">
            <Button variant="ghost" size="icon-sm" aria-label="Vis sidepanel" onClick={() => update({ sidebarCollapsed: false })}>
              <PanelLeftOpen />
            </Button>
          </div>
        )}
      </aside>

      {/* Mobile drawer */}
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="mobile-nav-overlay fixed inset-0 z-40 bg-black/30 md:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const trigger = menuButton.current;
              const target = navigatingFromMenu.current || !trigger?.getClientRects().length ? mainContent.current : trigger;
              navigatingFromMenu.current = false;
              target?.focus({ preventScroll: true });
            }}
            className="mobile-nav-panel fixed inset-y-0 left-0 z-50 flex w-[264px] max-w-[90vw] flex-col bg-surface-2 bg-linear-to-b from-accent-soft/35 to-surface-2 shadow-pop outline-none md:hidden"
          >
            <Dialog.Title className="sr-only">Hovedmenu</Dialog.Title>
            <div className="flex h-14 shrink-0 items-center justify-between px-4">
              <Logo />
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Luk menu"><X /></Button>
              </Dialog.Close>
            </div>
            <SidebarContent collapsed={false} onNavigate={() => {
              navigatingFromMenu.current = true;
              setMobileOpen(false);
            }} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-bg/80 px-4 backdrop-blur-md after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-linear-to-r after:from-accent/70 after:via-secondary/60 after:to-transparent md:hidden">
          <Button ref={menuButton} variant="ghost" size="icon" aria-label="Åbn menu" aria-haspopup="dialog" aria-expanded={mobileOpen} data-tour="nav" onClick={() => setMobileOpen(true)}>
            <Menu />
          </Button>
          <Logo />
          <div className="flex-1" />
          <Button variant="ghost" size="icon" aria-label="Søg" data-tour="search" onClick={() => setPaletteOpen(true)}>
            <Search />
          </Button>
          <NotificationBell collapsed />
        </header>
        <main ref={mainContent} tabIndex={-1} className="flex-1 outline-none">
          <OfflineBanner />
          <PastTermBanner />
          {children ?? <Outlet />}
        </main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <Tour paletteOpen={paletteOpen} openPalette={() => setPaletteOpen(true)} />
      <WhatsNew />
      <RatePrompt />
    </div>
  );
}
