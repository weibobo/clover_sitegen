/**
 * Least-recently-used cache.
 * This module is intended to be imported via the main class.
 *
 *     import { Lru } from '@clo/lib/Lru';
 *     // Extra types are in a `declare namespace`
 *     const opts: Lru.Options = { capacity: 2 };
 *     const lru = new Lru(opts);
 *
 * @module
 */

interface Options<K, V> {
  capacity: number;
  /**
   * decide how many units of size each entry takes.
   * For example, accessing `.byteLength` of a Buffer.
   */
  sizeFn?: (value: V, key: K) => number;
  /** called when `set` or `ensureUnusedCapacity` removes items. */
  evict?: (value: V, key: K) => void;
  /** called when anything removes items. */
  delete?: (value: V, key: K) => void;
}

/**
 * a Least-recently-used cache has a set capacity, removing the oldest item
 * when trying to insert an item that would exceed such capacity. this
 * implementation supports variable sized items, eviction callbacks, entry
 * locking, and JSON-compatible serialization.
 *
 * https://en.wikipedia.org/wiki/Cache_replacement_policies#LRU
 */
export class Lru<K, V> extends Map<K, V> {
  #order = new Map<K, Order<K>>();
  /** the most recently used */
  #head: K | none = none;
  /** the least recently used */
  #tail: K | none = none;
  #used: number = 0;
  #locked: number = 0;
  #capacity: number;
  #sizeFn: (value: V, key: K) => number;
  #deleteFn: null | ((value: V, key: K) => void);
  #evictFn: null | ((value: V, key: K) => void);

  constructor(opts: Options<K, V>) {
    super();
    const { capacity, sizeFn, delete: deleteFn, evict } = opts;
    this.#capacity = capacity;
    this.#sizeFn = sizeFn ?? (() => 1);
    this.#deleteFn = deleteFn ?? null;
    this.#evictFn = evict ?? null;
  }

  override clear() {
    super.clear();
    this.#order.clear();
    this.#head = none;
    this.#tail = none;
    this.#used = 0;
  }
  override delete(key: K): boolean {
    const entry = this.#evict(key);
    if (!entry) return false;
    this.#used -= entry[0];
    ASSERT(this.#order.delete(key));
    ASSERT(super.delete(key));
    return true;
  }
  override get(key: K): V | undefined {
    if (this.#head !== key) {
      const entry = this.#evict(key);
      if (!entry) return undefined;
      entry[1] = none, entry[2] = this.#head;
      UNWRAP(this.#order.get(this.#head as K))[1] = key;
      this.#head = key;
    }
    return super.get(key) as V;
  }
  override set(key: K, value: V): this {
    const size = this.#sizeFn(value, key);
    {
      const uc = this.unlockedCapacity;
      if (size > uc) {
        const label = uc === this.#capacity ? " " : " unlocked ";
        const msg = `Object of size ${size} exceeds${label}capacity ${uc}`;
        throw new RangeError(msg);
      }
    }

    const entry = this.#evict(key);
    if (entry) {
      // relocate
      this.#used -= entry[0];
      const head = this.#head;
      ASSERT(head !== key);
      entry[0] = size, entry[1] = none, entry[2] = this.#head;
      if (head !== none) UNWRAP(this.#order.get(this.#head as K))[1] = key;
      if (this.#tail === none) this.#tail = key;
    } else {
      // insertion
      const { size: mapSize } = this;
      const order: Order<K> = [size, none, mapSize > 0 ? this.#head : none, 0];
      this.#order.set(key, order);
      if (mapSize === 0) this.#tail = key;
      else if (this.#head !== none) {
        UNWRAP(this.#order.get(this.#head as K))[1] = key;
      }
    }

    this.#head = key;
    this.#used += size;
    try {
      this.ensureUnusedCapacity(0);
    } catch {
      ASSERT(false, "capacity is already verified");
    }
    super.set(key, value);
    return this;
  }

  /** prevent an item from being automatically evicted */
  lock(key: K): ts.Dispose {
    const order = this.#order.get(key);
    if (!order) throw new Error(`Key ${key} not in Lru`);
    const count = order[3] += 1;
    if (count === 1) this.#locked += order[0];
    return ts.defer(() => {
      const count = order![3] -= 1;
      if (count === 0) this.#locked -= order[0];
    });
  }

  /** evict items until there are `unused` capacity slots. */
  ensureUnusedCapacity(unused: number) {
    const uc = this.unlockedCapacity;
    if (unused > uc) {
      const label = uc === this.#capacity ? "capacity" : "unlocked capacity";
      const msg = `Can't ensure ${unused} unused capacity with ${label} ${uc}`;
      throw new RangeError(msg);
    }
    const needed = this.#used - this.#capacity + unused;
    if (needed <= 0) return;
    let remain = needed;
    const evictFn = this.#evictFn;
    const deleteFn = this.#deleteFn;
    const order = this.#order;
    let key = this.#tail;
    loop: {
      let hadLocks = false;
      while (key !== none) {
        const entry = UNWRAP(order.get(key));
        if (entry[3] > 0) {
          key = entry[1];
          hadLocks = true;
          continue;
        }
        ASSERT(this.#evict(key) === entry);
        if (evictFn) evictFn(super.get(key) as V, key);
        if (deleteFn) deleteFn(super.get(key) as V, key);
        ASSERT(this.#order.delete(key));
        ASSERT(super.delete(key));
        remain -= entry[0];
        if (remain <= 0) break loop;
        key = entry[1];
      }
      ASSERT(hadLocks);
      const msg = `Too many locked objects, cannot free ${unused} capacity`;
      throw new RangeError(msg);
    }
    this.#used -= needed - remain;
  }

  /** unlink an entry without removing it. */
  #evict(key: K) {
    const entry = this.#order.get(key);
    if (!entry) return null;
    const [, before, after] = entry;
    if (before !== none) {
      UNWRAP(this.#order.get(before as K))[2] = after;
    } else this.#head = after;
    if (after !== none) {
      UNWRAP(this.#order.get(after as K))[1] = before;
    } else this.#tail = before;
    return entry;
  }

  get capacity(): number {
    return this.#capacity;
  }
  set capacity(capacity: number) {
    this.#capacity = capacity;
    this.ensureUnusedCapacity(0);
  }
  get remaining(): number {
    return this.#capacity - this.#used;
  }
  get unlockedCapacity(): number {
    return this.#capacity - this.#locked;
  }
  get used(): number {
    return this.#used;
  }

  serialize(): Serialized<K, V>;
  serialize<OK, OV>(o: SerializeOptions<K, V, OK, OV>): Serialized<OK, OV>;
  serialize<OK, OV>(
    opts: SerializeOptions<K, V, OK, OV> = {},
  ): Serialized<OK, OV> {
    const { map = (k, v) => [k as unknown as OK, v as unknown as OV] } = opts;
    const result: Serialized<OK, OV> = [];
    const order = this.#order;
    let head = this.#head;
    while (head !== none) {
      const entry = UNWRAP(order.get(head), head);
      const kv = map(head, super.get(head) as V);
      head = entry[2];
      if (!kv) continue;
      const [key, value] = kv;
      result.push([key, value, entry[0]]);
    }
    return result;
  }
  revive<IK, IV>(
    entries: Serialized<IK, IV>,
    opts: SerializeOptions<IK, IV, K, V> = {},
  ) {
    const { map = (k, v) => [k as unknown as K, v as unknown as V] } = opts;
    const order = this.#order;
    let prev: Order<K> | null = null;
    let pk!: K;
    for (let i = entries.length - 1; i > 0; i -= 1) {
      const [ik, iv, size] = UNWRAP(entries[i]);
      const kv = map(ik, iv);
      if (!kv) continue;
      const [k, v] = kv;
      super.set(k, v);
      const current: Order<K> = [size, none, prev ? pk : none, 0];
      if (prev) prev[1] = k;
      order.set(k, prev = current);
      pk = k;
    }
  }
}

/** the first item is the most recently used. */
type Serialized<K, V> = Array<[K, V, number]>;

interface SerializeOptions<IK, IV, OK = IK, OV = IV> {
  /** null = omit in serialization/serialization */
  map?: (key: IK, value: IV) => [OK, OV] | null;
}

type Order<K> = [
  /** number of units computed at insertion time. */
  size: number,
  /** towards most recently used */
  before: K | none,
  /** towards least recently used */
  after: K | none,
  /** locking prevents automatic eviction */
  locks: number,
];

export declare namespace Lru {
  export type { Serialized, SerializeOptions };
}

const none: unique symbol = Symbol();
type none = typeof none;

import { ASSERT, UNWRAP } from "lib/assert.ts";
import * as ts from "lib/ts.ts";
