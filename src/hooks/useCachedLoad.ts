import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';

/**
 * A small in-memory "stale-while-revalidate" cache for the learning module.
 *
 * Why: Learn is navigated constantly (skill → chapter → question → back). Before,
 * every click remounted a component that showed a spinner and refetched. Now a
 * screen that was seen before renders its last data instantly and refreshes it
 * quietly in the background; only a never-seen screen shows a spinner.
 *
 * Rules:
 * - Entries belong to the signed-in user: the cache is emptied when the user changes
 *   (sign out / another account), so one candidate never sees another's data.
 * - The same request in flight is shared, so two components asking at once make one call.
 * - `staleMs` skips the background refresh while data is that fresh (Infinity for
 *   content that never changes, such as a written chapter).
 * - Persisted in localStorage per user, so after a refresh or a new sign-in every
 *   screen seen before opens instantly (then refreshes). Signing out deletes it.
 *   Bounded: the newest MAX_PERSISTED entries, each under MAX_ENTRY_CHARS, kept a week.
 */
interface Entry {
  data: unknown;
  at: number;
}

const store = new Map<string, Entry>();
const inFlight = new Map<string, Promise<unknown>>();
let owner: string | null | undefined;

const STORAGE_PREFIX = 'rp.learnCache.v1:';
const MAX_PERSISTED = 80;
const MAX_ENTRY_CHARS = 400_000;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function storageKey(user: string) {
  return STORAGE_PREFIX + user.toLowerCase();
}

function restore(user: string) {
  try {
    const raw = localStorage.getItem(storageKey(user));
    if (!raw) return;
    const saved = JSON.parse(raw) as [string, Entry][];
    const cutoff = Date.now() - MAX_AGE_MS;
    for (const [key, entry] of saved) if (entry.at > cutoff) store.set(key, entry);
  } catch {
    // Storage unavailable or corrupt: start empty.
  }
}

/** Writes the newest entries shortly after a change (batched, never blocks rendering). */
function schedulePersist() {
  const user = owner;
  if (!user) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const entries = Array.from(store.entries())
        .sort((a, b) => b[1].at - a[1].at)
        .filter(([, e]) => JSON.stringify(e.data ?? null).length < MAX_ENTRY_CHARS)
        .slice(0, MAX_PERSISTED);
      localStorage.setItem(storageKey(user), JSON.stringify(entries));
    } catch {
      // Quota exceeded or storage blocked: the in-memory cache still works.
    }
  }, 500);
}

function claim(user: string | null) {
  if (owner !== user) {
    // Signing out (a user, then none) deletes that user's saved copy from this browser.
    if (owner && !user) {
      try {
        localStorage.removeItem(storageKey(owner));
      } catch {
        // ignore
      }
    }
    clearTimeout(saveTimer);
    store.clear();
    inFlight.clear();
    owner = user;
    if (user) restore(user);
  }
}

function fetchShared<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = load()
    .then((data) => {
      store.set(key, { data, at: Date.now() });
      schedulePersist();
      return data;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

/** Warms the cache (e.g. the next chapter) without rendering anything; errors are ignored. */
export function prefetchCached<T>(key: string, load: () => Promise<T>, staleMs = 0): void {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < staleMs) return;
  fetchShared(key, load).catch(() => undefined);
}

/** Drops cached entries whose key starts with the prefix, so their next view refetches. */
export function invalidateCached(prefix: string): void {
  for (const key of Array.from(store.keys())) if (key.startsWith(prefix)) store.delete(key);
  schedulePersist();
}

export interface CachedLoad<T> {
  /** The last known data (cached or fresh); undefined only before the first load. */
  data: T | undefined;
  /** The error of the last load, only when there is no data to show. */
  error: unknown;
  /** True while a request is running (first load or background refresh). */
  refreshing: boolean;
  /** Refetches now, keeping the current data on screen. */
  reload: () => Promise<void>;
  /** Replaces the data locally (an optimistic update) and in the cache. */
  setData: (next: T) => void;
}

/**
 * Loads `key` with `load`, showing cached data first. Pass a null key to load nothing.
 * `load` may change identity between renders; only `key` decides when to load.
 */
export function useCachedLoad<T>(key: string | null, load: () => Promise<T>, staleMs = 0): CachedLoad<T> {
  const { user } = useAuth();
  claim(user?.email ?? null);

  const read = useCallback((k: string | null) => (k ? (store.get(k)?.data as T | undefined) : undefined), []);
  const [state, setState] = useState<{ key: string | null; data: T | undefined; error: unknown }>(() => ({
    key,
    data: read(key),
    error: null,
  }));
  const [refreshing, setRefreshing] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;

  // A new key shows that key's cached data at once (never the previous key's).
  let current = state;
  if (state.key !== key) {
    current = { key, data: read(key), error: null };
    setState(current);
  }

  const run = useCallback(async (k: string, force: boolean) => {
    const hit = store.get(k);
    if (!force && hit && Date.now() - hit.at < staleMs) return;
    setRefreshing(true);
    try {
      const data = await fetchShared(k, () => loadRef.current());
      setState((s) => (s.key === k ? { key: k, data, error: null } : s));
    } catch (error) {
      setState((s) => (s.key === k ? { ...s, error } : s));
    } finally {
      setRefreshing(false);
    }
  }, [staleMs]);

  useEffect(() => {
    if (key) void run(key, false);
  }, [key, run]);

  const reload = useCallback(async () => {
    if (key) await run(key, true);
  }, [key, run]);

  const setData = useCallback(
    (next: T) => {
      if (!key) return;
      store.set(key, { data: next, at: Date.now() });
      schedulePersist();
      setState({ key, data: next, error: null });
    },
    [key],
  );

  return {
    data: current.data,
    error: current.data === undefined ? current.error : null,
    refreshing,
    reload,
    setData,
  };
}
