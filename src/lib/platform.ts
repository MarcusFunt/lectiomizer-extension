// Which build this is, and the few things shared code needs from the phone app.
//
// Shared code (src/app, src/features, src/lib, src/components) must never import
// `@capacitor/*` or `@/mobile/*`: the extension would bundle them. It asks here
// instead; src/mobile fills in the host at start-up (initMobile).

/** The phone app build (vite.mobile.config.ts). A constant at build time, so the other branch is dropped. */
export const isMobile: boolean = import.meta.env.MODE === 'mobile';

/**
 * Inside the iOS/Android shell, as opposed to the same build in a browser (`npm run dev:mobile`).
 * The shell defines `Capacitor` before any script runs, so this is known while modules load.
 */
export const isNativeShell: boolean = isMobile && !!(globalThis as any).Capacitor?.isNativePlatform?.();

/**
 * The phone app talking to the real Lectio. A browser, and a shell loaded from the dev
 * server, show the captured pages from ./fixtures instead – unless VITE_LECTIO=live.
 */
export const isLiveMobile: boolean = isNativeShell && (import.meta.env.PROD || import.meta.env.VITE_LECTIO === 'live');

/** A Mac, iPhone or iPad: shortcuts use ⌘ there and Ctrl everywhere else (Linux, Windows, ChromeOS). */
export const isMac: boolean = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
/** The modifier as it should be shown: `shortcut('K')` is ⌘K on a Mac and Ctrl+K elsewhere. */
export const shortcut = (key: string) => (isMac ? `⌘${key}` : `Ctrl+${key}`);

/** What this build can do. Pages hide what it can't; in the extension everything is on. */
export const can = {
  /** Google Calendar sync (extension `identity` API; Google refuses sign-in in an embedded web view). */
  googleCalendar: !isMobile,
  /** "Åbn Lectiomizer i stedet for Lectio" (declarativeNetRequest). */
  takeover: !isMobile,
  /** The toolbar popup. */
  toolbarPopup: !isMobile,
  /** The bridge to a local MCP server. */
  mcpBridge: !isMobile,
  /** Checking Lectio while the app is closed. The phone app only checks while it is open. */
  backgroundChecks: !isMobile,
  /** Keyboard shortcuts and the ⌘K hint. */
  keyboardShortcuts: !isMobile,
  /**
   * Playing an iBog's video inside the page: the player only starts when it is told it
   * sits on the book's own site (a declarativeNetRequest rule, lib/ibog/video.ts).
   */
  inlineBookVideos: !isMobile,
};

export interface PlatformHost {
  /**
   * Show a web page to the student without leaving the app: Lectio's own pages with
   * their Lectio session, anything else as a plain in-app browser. Resolves when it closes.
   */
  openUrl(url: string): Promise<void>;
  /** Show Lectio's login page. Resolves when it closes: true if it ended on a signed-in Lectio page. */
  login(url: string): Promise<boolean>;
  /** A file the student asked for (.ics, .zip, an image): the system share/save sheet. */
  saveFile(file: Blob, filename: string): Promise<void>;
  /** A light tap of feedback. */
  haptic(kind: 'selection' | 'success' | 'warning'): void;
  /** What the extension sends to its background script (src/lib/sync/hooks.ts `send`). */
  send(message: Record<string, unknown>): Promise<unknown>;
}

let probe: HTMLElement | undefined;
/**
 * `collisionPadding` for Radix popovers and menus. They float over the page but cannot cover
 * the phone app's native bars, so there they keep clear of the space the bars take
 * (--chrome-top / --chrome-bottom in src/styles/app.css) and of the screen's side insets
 * (the notch in landscape, the iPhone Duo's vertical bar). Elsewhere it is `base` unchanged.
 */
export function clearOfBars(base: number): number | { top: number; right: number; bottom: number; left: number } {
  if (!isMobile || typeof document === 'undefined') return base;
  if (!probe?.isConnected) {
    probe = document.createElement('div');
    // Padding is the one place a computed style hands var(), env() and calc() back as pixels.
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;padding:var(--chrome-top) env(safe-area-inset-right,0px) var(--chrome-bottom) env(safe-area-inset-left,0px)';
    document.body.append(probe);
  }
  const style = getComputedStyle(probe);
  const px = (value: string) => (Number.parseFloat(value) || 0) + base;
  return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) };
}

let host: PlatformHost | null = null;
export const setPlatformHost = (h: PlatformHost) => {
  host = h;
};
/** null in the extension and in tests. */
export const platformHost = (): PlatformHost | null => host;
