/** informational */
export function info(...args: unknown[]) {
  globalLog(...args);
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
export function debug(...args: unknown[]) {
  globalLog(...args);
}

export interface Scope {
  /** default call signature is informational scope */
  (...args: unknown[]): void;
  /** informational */
  info(...args: unknown[]): void;
  /** advisory */
  warn(...args: unknown[]): void;
  /** failure */
  error(...args: unknown[]): void;

  /** prefix */
  name: string;
  scoped(name: string): Scope;
}

/** custom scopes are colored based on the name */
export function scoped(name: string): Scope {
  return globalLog.scoped(name);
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
  format(
    now: ReturnType<typeof performance.now>,
    focus: boolean,
  ): string | null;
  /** 'null' to never update (use 'onChange'). defaults to 12 fps */
  fps?: number | null;
  /** Subscribe to manual widget updates. Call `rerender` when needed. */
  onChange?(rerender: () => void): () => void;
  // /**
  //  * listen for keyboard events.
  //  */
  // onKey?(key: string): void;
}

const globalWidgetHost = /* @__PURE__ */ (() => {
  const widget = headless.widgetHost({
    // TODO: consider synchronization and make these async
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
import type * as ts from "lib/ts.ts";
