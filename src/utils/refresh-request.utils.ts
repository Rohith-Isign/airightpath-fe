/** Share only pending work. A later refresh always starts a new request. */
export function createSingleFlight<K, V>() {
  const pending = new Map<K, Promise<V>>();
  return (key: K, load: () => Promise<V>): Promise<V> => {
    const existing = pending.get(key);
    if (existing) return existing;
    const request = Promise.resolve().then(load).finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  };
}

/** Focus and visibility often arrive together; neither should overlap an active refresh. */
export function createRefreshRunner(refresh: () => void | Promise<void>, now = Date.now) {
  let pending: Promise<void> | undefined;
  let lastStart = -Infinity;
  return (): Promise<void> => {
    if (pending) return pending;
    if (now() - lastStart < 250) return Promise.resolve();
    lastStart = now();
    pending = Promise.resolve().then(refresh).catch(() => {
      // Background callers own their error UI. A failed refresh must permit the next attempt.
    }).finally(() => { pending = undefined; });
    return pending;
  };
}
