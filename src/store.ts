import { useEffect, useRef, useState } from "preact/hooks";

export interface Store<T> {
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(fn: () => void): () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      value = typeof next === "function" ? (next as (p: T) => T)(value) : next;
      subs.forEach((fn) => fn());
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

/**
 * The store's value, and a new drawing whenever it is written.
 *
 * A component starts to listen in an effect, which runs after the page has been painted, not while it is drawn. A
 * value written in between was written while this component did not listen yet. So it reads the store once more
 * when it starts to listen, and draws again if the store no longer holds what it drew (web#92: the settings
 * answered with the account's email between the rail's first drawing and its effect, and the line stayed "Account").
 */
export function useStore<T>(store: Store<T>): T {
  const [, tick] = useState(0);
  const value = store.get();
  const drawn = useRef(value);
  drawn.current = value;
  useEffect(() => {
    const again = () => tick((n) => n + 1);
    const stop = store.subscribe(again);
    if (!Object.is(store.get(), drawn.current)) again();
    return stop;
  }, [store]);
  return value;
}
