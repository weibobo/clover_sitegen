/**
 * type-safe, browser compatible, mini event emitter.
 * this module is intended to be imported via the main class.
 *
 * ```ts
 *     import { Events } from '@clo/lib/Events';
 *     const emitter = new Events<{ change: [string] }>();
 * ```
 *
 * @module
 */

/**
 * minimal event emitter supporting typed events. Unlike `EventTarget` and
 * `node:events`, this supports an `onAny`, which is used by `lib/progress.ts`
 *
 * beware that the type parameter cannot be an `interface`.
 */
export class Events<Map extends Events.Map> {
  #channels: { [C in keyof Map]?: Array<(...args: Map[C]) => void> } = {};
  #global: Array<(channel: keyof Map, args: unknown[]) => void> = [];

  /**
   * Listen for events on the specified channel
   * ```ts
   * using dispose = events.on("change", () => { ... });
   * // disposable will remove the listener on scope exit.
   * // alternatively, can use `const` and call `dispose()`.
   * ```
   */
  on<C extends keyof Map>(channel: C, cb: Events.Handler<Map[C]>): ts.Dispose {
    const list = this.#channels[channel] ??= [];
    list.push(cb);
    return ts.defer(() => void (list.splice(list.indexOf(cb)), 1));
  }
  /**
   * Listen for one event on the specified channel
   * ```ts
   * // can be awaited
   * const [data] = await events.once("something");
   * // can be given a callback
   * events.once("something", (data) => { ... });
   * // can be cancelled
   * const cancelable = events.once("something");
   * cancelable.then(() => assert(false));
   * cancelable.cancel();
   * ```
   */
  once<C extends keyof Map>(
    channel: C,
    cb?: Events.Handler<Map[C]>,
  ): async.Cancelable<Map[C]> {
    let dispose: ts.Dispose | null = null;
    return async.makeCancelable(
      new Promise((resolve) =>
        dispose = this.on(channel, (...args) => {
          UNWRAP(dispose)();
          resolve(args);
          cb?.(...args);
        })
      ),
      () => dispose?.(),
    );
  }
  /** Listen for any event */
  onAny(cb: (channel: keyof Map, args: unknown[]) => void): ts.Dispose {
    this.#global.push(cb);
    return ts.defer(() =>
      void (this.#global.splice(this.#global.indexOf(cb)), 1)
    );
  }
  /** Emit an event on the specified channel */
  emit<C extends keyof Map>(channel: C, ...args: Map[C]): void {
    this.#channels[channel]?.forEach((cb) => cb(...args));
  }
}

export namespace Events {
  export type Map = { [key: string]: unknown[] };
  export type Handler<Args extends unknown[]> = (...args: Args) => void;
}

import * as ts from "lib/ts.ts";
import * as async from "lib/async.ts";
import { UNWRAP } from "./assert.ts";
