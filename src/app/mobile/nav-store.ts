// Connects the navigation model (tabs.ts) to the router: every navigation becomes
// an event, and the shell's own navigations carry their intent along.
import { motionScrollBehavior } from '@/lib/motion';
import type { createHashRouter } from 'react-router';
import { initNav, navReduce, type Command, type Intent, type NavState } from './tabs';

type Router = ReturnType<typeof createHashRouter>;

const pathOf = (location: { pathname: string; search: string }) => location.pathname + location.search;

let router: Router | null = null;
let state: NavState | null = null;
// The state as it was at each page the router has shown lately, by location key: the shell
// renders with the state belonging to the location React is rendering, not a newer one.
const history = new Map<string, NavState>();
let pending: Intent | undefined;

function remember(key: string, next: NavState) {
  state = next;
  history.delete(key);
  history.set(key, next);
  if (history.size > 30) history.delete(history.keys().next().value!);
}

/** Follow this router. Called once, right after the router is created (before anything navigates). */
export function attachNav(to: Router) {
  router = to;
  let shown = to.state.location;
  remember(shown.key, initNav({ key: shown.key, path: pathOf(shown) }));
  to.subscribe(({ location, historyAction }) => {
    // The same location object: loading states and fetchers, not a navigation. (Not the key: an
    // address set from outside the router – a notification opening its page – has the first page's key.)
    if (location === shown) return;
    shown = location;
    const intent = pending;
    pending = undefined;
    remember(location.key, navReduce(state!, { action: historyAction, key: location.key, path: pathOf(location), intent }));
  });
}

/** The tabs as they were when the router was on `key` (useLocation().key); the latest when that is unknown. */
export const navAt = (key: string): NavState => history.get(key) ?? state!;

/** Carry out a command from tabs.ts. */
export function runNav(command: Command | null) {
  if (!command || !router) return;
  if (command.type === 'scrollTop') {
    window.scrollTo({ top: 0, behavior: motionScrollBehavior() });
    return;
  }
  const { intent } = command;
  pending = intent;
  // Should the router drop the navigation, the intent must not stick to the next one.
  void router.navigate(command.to, { replace: command.replace }).finally(() => {
    if (pending === intent) pending = undefined;
  });
}
