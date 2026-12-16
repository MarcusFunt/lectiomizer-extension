import { useEffect, useRef, type PointerEvent } from 'react';

// Shared with React.lazy so an intent preload and a navigation use the same chunk.
// These imports load code only. Data requests remain owned by the page.
export const routeLoaders = {
  '/': () => import('@/features/home/HomePage'),
  '/schedule': () => import('@/features/schedule/SchedulePage'),
  '/assignments': () => import('@/features/assignments/AssignmentsPage'),
  '/homework': () => import('@/features/homework/HomeworkPage'),
  '/messages': () => import('@/features/messages/MessagesPage'),
  '/grades': () => import('@/features/grades/GradesPage'),
  '/absence': () => import('@/features/absence/AbsencePage'),
  '/questionnaires': () => import('@/features/questionnaires/QuestionnairesPage'),
  '/chat': () => import('@/features/chat/ChatPage'),
};

export function createRoutePreloader(loaders: Record<string, () => Promise<unknown>>) {
  const pending = new Map<string, Promise<void>>();
  return (path: string): Promise<void> => {
    if (!Object.hasOwn(loaders, path)) return Promise.resolve();
    const previous = pending.get(path);
    if (previous) return previous;
    const task = Promise.resolve().then(loaders[path]).then(
      () => undefined,
      () => { pending.delete(path); },
    );
    pending.set(path, task);
    return task;
  };
}

const preload = createRoutePreloader(routeLoaders);

function canPreload() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !connection?.saveData;
}

export function useRouteIntent(path: string) {
  const timer = useRef<number | undefined>(undefined);
  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  };
  useEffect(() => () => window.clearTimeout(timer.current), [path]);
  const start = () => {
    cancel();
    if (canPreload()) void preload(path);
  };
  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      cancel();
      if (canPreload()) timer.current = window.setTimeout(start, 100);
    },
    onPointerLeave: cancel,
    onFocus: start,
    onBlur: cancel,
  };
}
