/**
 * By using `lib/log.ts`, your application gets easy scoped logging as well as
 * integration with terminal widgets such as `lib/log/progress.ts`. The pattern
 * for using this module is to shadow the global `console` with a local scope:
 *
 *     import * as log from "@clo/lib/log";
 *     const console = log.scoped("http");
 *     console("hi!"); // debug
 *
 * Or to use the global socpe, import the namespace as `console`.
 *
 *     import * as console from "@clo/lib/log";
 *
 * Now, the code reads familiarly and output is organized.
 *
 * This module offers a Node.js integration to have logs go to the standard
 * output. Custom writers can be used with `lib/log/headless.ts`.
 *
 * @module
 */

/**
 * Logging scopes implement part of the `Console` API
 */
export interface Scope {
  /** emit an informational message */
  info(...args: unknown[]): void;
  /** emit an advisory message */
  warn(...args: unknown[]): void;
  /** emit a failure message */
  error(...args: unknown[]): void;

  /**
   * emit a debugging message. */
  log(...args: unknown[]): void;
  /**
   * emit a debugging message. this method is in place for compatibility with
   * the `console` API. prefer calling `.log` directly.
   */
  debug(...args: unknown[]): void;

  /** create a nested sub-scope */
  scoped(name: string): Scope;
}

/** custom scopes are colored based on the name */
export function scoped(name: string): Scope {
  return globalLog.scoped(name);
}

// These functions implement `Scope`. If a function takes in `Scope`, the
// namespace import of this file can be passed to it.

/** informational */
export function info(...args: unknown[]) {
  globalLog.info(...args);
}
/** advisory */
export function warn(...args: unknown[]) {
  globalLog.warn(...args);
}
/** failure */
export function error(...args: unknown[]) {
  globalLog.error(...args);
}
/** debugging */
export function log(...args: unknown[]) {
  globalLog.log(...args);
}
/** debugging */
export function debug(...args: unknown[]) {
  globalLog.debug(...args);
}

/**
 * no built-in prefix or formatting. ensures the text does not interweave.
 * data will be flushed in the next frame or when drawing is unlocked.
 */
export function writeLine(text: string) {
  globalWidgetHost.writeLine(text);
}

/**
 * while locked, no widgets will draw. prefer `writeLine`.
 * this lock is not exclusive.
 */
export function getDrawLock(): ts.Dispose {
  return globalWidgetHost.getDrawLock();
}

/**
 * a widget is an interactive display that persists at the end
 * of the log. this can be used to implement status bars, progress
 * indicators, and other human i/o. only 'format' is required.
 */
export function startWidget(widget: Widget): ts.Dispose {
  return globalWidgetHost.startWidget(widget);
}

export interface Widget {
  /**
   * return the widget's text. return null to detach the widget.
   * may get called more often than the specified `fps`.
   * supports color codes but not ansi cursor movements.
   */
  format(now: ReturnType<typeof performance.now>): string | null;
  /** 'null' to never update (use 'onChange'). defaults to 12 fps */
  fps?: number | null;
  /** Subscribe to manual widget updates. Call `rerender` when needed. */
  onChange?(rerender: () => void): () => void;
  // /**
  //  * listen for keyboard events.
  //  */
  // onKey?(key: string): void;
}

const globalWidgetHost = /* @__PURE__ */ ((): headless.WidgetHost => {
  const { process } = globalThis;
  if (!process || !process.stderr.isTTY) {
    return {
      // TODO: allow passing a level here
      writeLine: (line) => console["log"](line),
      getDrawLock: () => ts.defer(() => {}),
      startWidget: (w) => {
        const close = w.onChange?.(() => {});
        return ts.defer(close ?? (() => {}));
      },
      cancel: () => {},
    };
  }
  const widget = headless.widgetHost({
    // TODO:allow passing a level here to put debug, warn and errors on stderr
    writeOutput: (string) => process.stdout.write(string),
    writeInteractive: (string) => process.stderr.write(string),
    now: () => performance.now(),
    wait: (ms, cb) => {
      const id = setTimeout(cb, ms);
      return () => clearTimeout(id);
    },
    getSize: () => process.stderr,
  });
  process.addListener("beforeExit", () => widget.cancel());
  process.addListener("exit", () => widget.cancel());
  return widget;
})();
const globalLog = /* @__PURE__ */ headless.logger({
  log: globalWidgetHost,
  colors: process.stderr.isTTY,
});

import process from "node:process";
import * as headless from "lib/log/headless.ts";
import * as ts from "lib/ts.ts";
