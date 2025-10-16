const five_minutes = 5 * 60 * 1000;

/*** @deprecated */
interface ARCEValue<T> {
  value: T;
  [Symbol.dispose]: () => void;
}

/*** @deprecated */
export function RefCountedExpirable<T>(
  init: () => Promise<T>,
  deinit: (value: T) => void,
  expire: number = five_minutes,
): () => Promise<ARCEValue<T>> {
  let refs = 0;
  let item: ARCEValue<T> | null = null;
  let loading: Promise<ARCEValue<T>> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function deref() {
    ASSERT(item !== null);
    if (--refs !== 0) return;
    ASSERT(timer === null);
    timer = setTimeout(() => {
      ASSERT(refs === 0);
      ASSERT(loading === null);
      ASSERT(item !== null);
      deinit(item.value);
      item = null;
      timer = null;
    }, expire);
  }

  return async function (): Promise<ARCEValue<T>> {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (item !== null) {
      refs++;
      return item;
    }
    if (loading !== null) {
      refs++;
      return loading;
    }
    const p = Promise.withResolvers<ARCEValue<T>>();
    loading = p.promise;
    try {
      const value = await init();
      item = { value, [Symbol.dispose]: deref };
      refs++;
      p.resolve(item);
      return item;
    } catch (e) {
      p.reject(e);
      throw e;
    } finally {
      loading = null;
    }
  };
}

export function once<T>(fn: () => Promise<T>): () => Promise<T> {
  let result: T | Promise<T> | null = null;
  return async () => {
    if (result) return result;
    try {
      result = await (result = fn());
    } catch (err) {
      result = null;
      throw err;
    }
    return result;
  };
}

export class Watch<T> {
  #value: T;
  #observers = new Set<WatchCallback<T>>();
  constructor(value: T) {
    this.#value = value;
  }

  on(cb: WatchCallback<T>): () => void {
    this.#observers.add(cb);
    return () => void this.#observers.delete(cb);
  }
  once(cb: WatchCallback<T>): void {
    const once = (n: T, p: T) => (cb(n, p), this.#observers.delete(once));
    this.#observers.add(once);
  }

  next(): Promise<T> {
    return new Promise((resolve) => this.once(resolve));
  }

  until(condition: (v: T) => boolean): Promise<T> {
    if (condition(this.#value)) return Promise.resolve(this.#value);
    return new Promise((resolve) => {
      function check(next: T) {
        if (condition(next)) resolve(next), release();
      }
      const release = this.on(check);
    });
  }

  get value(): T {
    return this.#value;
  }
  set value(next: T) {
    const prev = this.#value;
    if (prev !== next) {
      this.#value = next;
      this.#observers.forEach((cb) => cb(next, prev));
    }
  }
}
type WatchCallback<T> = (next: T, prev: T) => void;

/**
 * when two requests with the same args come in at the same time, the response
 * from them is shared. after returning, the data is no longer stored.
 */
export class DedupeConcurrent<Args extends unknown[], Ret> {
  pending: Map<unknown, Promise<Ret>> = new Map();
  constructor(
    public fn: (...args: Args) => Promise<Ret>,
    public keyFn: (args: Args) => unknown = JSON.stringify,
  ) {}

  isPending(...args: Args): boolean {
    return this.pending.has(this.keyFn(args));
  }

  /** Unbound to allow easily exporting this callback */
  get = (...args: Args): Promise<Ret> => {
    const k = this.keyFn(args);
    let promise = this.pending.get(k);
    if (promise) return promise;
    promise = this.fn(...args);
    this.pending.set(k, promise);
    void promise.finally(() => void this.pending.delete(k));
    return promise;
  };
}

/**
 * when two requests with the same args come, the result of the first is memoized.
 */
export class OnceMap<Args extends unknown[], Ret> {
  cache: Map<unknown, Promise<Ret>> = new Map();
  constructor(
    public fn: (...args: Args) => Promise<Ret>,
    public keyFn: (args: Args) => unknown = JSON.stringify,
  ) {}

  has(...args: Args): boolean {
    return this.cache.has(this.keyFn(args));
  }

  /** Unbound to allow easily exporting this callback */
  getOrRun = (...args: Args): Promise<Ret> => {
    const k = this.keyFn(args);
    let promise = this.cache.get(k);
    if (promise) return promise;
    promise = this.fn(...args);
    this.cache.set(k, promise);
    return promise;
  };
}

export class PromiseAggregator {
  failures: unknown[] = [];
  promises: Set<Promise<unknown>> = new Set();

  push(p: Promise<unknown>) {
    p = p.then(
      () => {
        this.promises.delete(p);
      },
      (err) => {
        this.failures.push(err);
      },
    );
    this.promises.add(p);
  }

  async all() {
    while (this.promises.size > 0) {
      const wait = [...this.promises];
      this.promises.clear();
      await Promise.all(wait);
    }
    if (this.failures.length > 0) {
      const agg = new AggregateError(this.failures);
      this.failures = [];
      throw agg;
    }
  }

  [Symbol.asyncDispose](): Promise<void> {
    return this.all();
  }
}

/** A promise that can be cancelled. */
export type Cancelable<T> = Promise<T> & Disposable & { cancel: VoidFunction };

/** Make an existing promise cancelable. */
export function makeCancelable<T>(
  promise: Promise<T>,
  cancel: ts.VoidFunction,
): Cancelable<T> {
  const p = promise as Cancelable<T>;
  p[Symbol.dispose] = cancel;
  p.cancel = cancel;
  return p;
}

export function delay(ms: number): Cancelable<void> {
  let t: ts.Timer | null = null;
  return makeCancelable(
    new Promise((resolve) => {
      t = globalThis.setTimeout(() => (t = null, resolve()), ms);
    }),
    () => {
      if (t != null) clearTimeout(t);
    },
  );
}

import { ASSERT } from "lib/assert.ts";
import * as ts from "lib/ts.ts";
