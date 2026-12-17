// Fetch a school year's schedule with limited concurrency. Finished weeks are
// cached briefly because Lectio can still correct past lessons.
import { useCallback, useMemo, useRef, useState } from 'react';
import { useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getPage } from '@/lib/lectio/client';
import { PATHS, pageUrl } from '@/lib/lectio/paths';
import { useSchoolId } from '@/lib/lectio/query';
import { readSchedule } from '@/lib/lectio/readers/schedule.js';
import { getItem, setItem } from '@/lib/storage';
import { withStorageLock } from '@/lib/storage-lock';
import { limiter } from '@/features/people/directory';
import type { RawLesson } from '@/features/schedule/lessons';
import { weekParam, weekPath, type WeekRef } from '@/features/schedule/week';
import { inWeek, schoolYearWeeks, slim, weekFinished, type SlimLesson } from './stats';

const limit = limiter(4);
const WEEK_CACHE_MS = 7 * 86400_000;
type SavedWeeks = Record<string, { lessons: SlimLesson[]; savedAt: number } | SlimLesson[]>;

function freshWeek(entry: SavedWeeks[string] | undefined): SlimLesson[] | null {
  if (!entry || Array.isArray(entry) || !Array.isArray(entry.lessons)) return null;
  const age = Date.now() - entry.savedAt;
  return Number.isFinite(age) && age >= 0 && age < WEEK_CACHE_MS ? entry.lessons : null;
}

// Serialize writes across extension pages and keep a newer fetch if requests
// finish out of order. Cache failures never prevent the story from opening.
function saveWeek(client: QueryClient, key: string, week: string, lessons: SlimLesson[], savedAt: number) {
  return withStorageLock('wrapped:' + key, async () => {
    const saved = await getItem<SavedWeeks>(key, {});
    const previous = saved[week];
    if (previous && !Array.isArray(previous) && previous.savedAt > savedAt) return;
    const next = { ...saved, [week]: { lessons, savedAt } };
    await setItem(key, next);
    client.setQueryData(['wrapped-saved', key], next);
  });
}

export interface YearLessons {
  weeks: WeekRef[];
  /** Weeks loaded so far (from Lectio or saved). */
  done: number;
  lessons: SlimLesson[] | null;
  /** Weeks that failed (after a retry). */
  failed: number;
  error: unknown;
  retry: () => void;
  refresh: () => void;
}

/** `owner` keeps one student's saved weeks apart from another's on the same browser. */
export function useYearLessons(year: number, owner: string | null, enabled: boolean, now: Date): YearLessons {
  const school = useSchoolId();
  const client = useQueryClient();
  const sessionId = useRef(Math.random().toString(36).slice(2)).current;
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey(old => Math.max(Date.now(), old + 1)), []);
  const weeks = useMemo(() => schoolYearWeeks(year, now), [year, now.toDateString()]);
  const storeKey = `wrapped-weeks:${school}:${owner ?? '-'}:${year}`;
  const saved = useQuery({
    queryKey: ['wrapped-saved', storeKey],
    queryFn: () => owner ? getItem<SavedWeeks>(storeKey, {}).catch(() => ({} as SavedWeeks)) : Promise.resolve({} as SavedWeeks),
    enabled,
    staleTime: Infinity,
  });

  const results = useQueries({
    queries: weeks.map(ref => {
      const id = weekParam(ref);
      const url = pageUrl(school, weekPath(PATHS.schedule, ref));
      const finished = weekFinished(ref, now);
      return {
        queryKey: ['wrapped-week', school, owner ?? sessionId, url, refreshKey],
        enabled: enabled && saved.isSuccess,
        staleTime: finished ? 0 : 5 * 60_000,
        gcTime: 60 * 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
        queryFn: async (): Promise<SlimLesson[]> => {
          const kept = finished && owner && !refreshKey ? freshWeek(saved.data?.[id]) : null;
          if (kept) return kept;
          const requestedAt = Date.now();
          const raw = await limit(async () => readSchedule(await getPage(url)) as RawLesson[]);
          const lessons = inWeek(raw.filter(l => !l.private), ref, year).map(slim);
          // Lectio may return another week outside the school year.
          const answeredOtherWeek = raw.length > 0 && lessons.length === 0;
          if (finished && owner && !answeredOtherWeek) void saveWeek(client, storeKey, id, lessons, requestedAt).catch(() => {});
          return lessons;
        },
      };
    }),
  });

  const done = results.filter(r => r.isSuccess && !r.isFetching).length;
  const failedResults = results.filter(r => r.isError);
  const complete = done === weeks.length;
  const version = results.map(r => r.dataUpdatedAt).join();
  const lessons = useMemo(
    () => (complete ? results.flatMap(r => r.data || []) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [complete, version],
  );
  return {
    weeks,
    done,
    lessons,
    failed: failedResults.length,
    error: failedResults[0]?.error ?? saved.error ?? null,
    retry: () => failedResults.forEach(r => r.refetch()),
    refresh,
  };
}
