/**
 * by using `lib/log.ts`, your application gets easy scoped logging as well as
 * integration with terminal widgets such as `lib/progress.ts`.
 *
 * the pattern for using this module is to shadow the global `console` with a
 * per-file logging scope:
 *
 * ```ts
 * import * as log from "@clo/lib/log";
 * const console = log.scoped("http");
 * console.info("Hello world!"); // info message
 * console.log("hi!"); // debug message only
 * ```
 *
 * or to use the global scope, import the module's namespace as `console`.
 *
 * ```ts
 * import * as console from "@clo/lib/log";
 * ```
 *
 * now, the code reads familiarly (`console.log` is universally understood),
 * but the output is organized into relevant scopes.
 *
 * in addition to static log messages, a system for interactive I/O
 * {@linkcode Widget} is provided by calling {@linkcode startWidget}. these
 * allow showing temporary or interactive information, such as program status
 * or input prompts. a powerful example of this system in action is
 * `lib/progress.ts`, which uses a log widget by default to show status.
 * (TODO: widgets cannot recieve "input" data yet)
 *
 * this module offers two environment integrations:
 * - in node.js, log messages are colored depending on the level and show
 *   widgets directly under the long using ANSI cursor controls.
 * - otherwise, logs are surfaced using the global `console` API
 *
 * custom log integrations can be built on top of this module by calling
 * `log.tee()` to duplicate all messages elsewhere. for example, a project may set up
 *
 * @module
 */

/**
 * logging scopes implement part of the `Console` API. the `log` module itself
 * satisfies this interface.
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
   * @internal
   */
  debug(...args: unknown[]): void;

  /** create a nested sub-scope */
  scoped(name: string): Scope;
  /** redirect the logging output of this scope somewhere else */
  tee(writer: (message: Message) => void): ts.Dispose;
}

export const originalLogArgs = Symbol("originalLogArgs");
export interface Message {
  level: "error" | "warn" | "info" | "debug";
  /** ANSI-styled unicode text */
  text: string;
  /** datetime in milliseconds since UNIX epoch */
  time: number;
  /** scope name */
  scope?: string | null;
  /** captured stack. */
  stack?: stack.Frame[];
  /** arbitrary data from the logging source. */
  custom?: Partial<Record<string, unknown>>;
  /**
   * original logging arguments, if present. this field is indexed by a symbol
   * so that it is lost during JSON serialization, as callers are allowed to log
   * non-serializable data.
   */
  [originalLogArgs]?: unknown[];
}

// these functions implement `Scope` for the module's namespace. that means if
// a function takes in `Scope`, this file's namespace satisfies that.

/** emit an informational message on the global log scope */
export function info(...args: unknown[]) {
  globalLog.info(...args);
}
/** emit an advisory message on the global log scope */
export function warn(...args: unknown[]) {
  globalLog.warn(...args);
}
/** emit an failure message on the global log scope */
export function error(...args: unknown[]) {
  globalLog.error(...args);
}
/** emit an debug message on the global log scope */
export function log(...args: unknown[]) {
  globalLog.log(...args);
}
/**
 * emit an debug message on the global log scope. this method is in place for
 * compatibility with the `console` API. prefer calling `.log` directly.
 * @internal
 */
export function debug(...args: unknown[]) {
  globalLog.debug(...args);
}

export function scoped(name: string): Scope {
  return globalLog.scoped(name);
}

/**
 * a widget is an interactive display that persists at the end
 * of the log. this can be used to implement status bars, progress
 * indicators, and other human I/O. only 'format' is required.
 *
 * ```ts
 * using _ = log.startWidget({
 *   format: (now) => `It is ${new Date().toString()} right now\n`
 *                  + `A random number: ${Math.random()}`,
 *   // no trailing '\n' is needed.
 * });
 * await async.delay(10000);
 *
 * import * as log from "@clo/lib/log.ts";
 * import * as async from "@clo/lib/async.ts";
 * ```
 */
export function startWidget(widget: Widget): ts.Dispose {
  return globalWidgetHost.startWidget(widget);
}

/**
 * no built-in prefix or formatting. ensures the text does not interweave. data
 * will be flushed in the next frame or when drawing is {@link getDrawLock|unlocked}.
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

export function headlessScope(dispatch: DispatchFunction): Scope {
  return new Scope(dispatch);
}

/** See {@linkcode startWidget} */
export interface Widget {
  /**
   * return the widget's text. return null to detach the widget.
   * may get called more often than the specified `fps`.
   * supports color codes but not ansi cursor movements.
   */ format(
    now: ReturnType<typeof performance.now>,
  ):
    | string
    | null; /** 'null' to never update (use 'onChange'). defaults to 12 fps */
  fps?:
    | number
    | null; /** Subscribe to manual widget updates. Call `rerender` when needed. */
  onChange?(rerender: () => void): () => void;
  /** listen for keyboard events. */
  onKey?(key: string): void;
}

/** {@linkcode widgetHost}'s input takes terminal i/o as well as timing APIs */
export interface HeadlessWidgetEnv {
  /** Recieves ANSI escape sequences for interactive data. */
  writeInteractive(text: string): void;
  /** Recieves log content (from `writeLine`). */
  writeOutput(text: string): void;
  /** Monotonic. */
  now(): ReturnType<typeof performance.now>;
  /** 0ms indicates "one frame". */
  wait(ms: number, cb: () => void): () => void;
  /** Called often. */
  getSize(): { columns: number; rows: number };
  /** Called to enable input events */
  onInput?(write: (bytes: Uint8Array | string) => void): () => void;
}

/** an implementation of an ANSI-based widget host */
export interface HeadlessWidgetHost {
  /** see the top-level {@linkcode writeLine} function */
  writeLine(text: string): void;
  /** see the top-level {@linkcode getDrawLock} function */
  getDrawLock(): ts.Dispose;
  /** see the top-level {@linkcode startWidget} function */
  startWidget(widget: Widget): ts.Dispose;
  /** stop all widgets and remove all timers. */
  cancel(): void;
}

interface WidgetState {
  frameTime: number;
  next: number;
  unsub: (() => void) | null;
}

/**
 * terminal widget rendering is done by specifying all system APIs up front in
 * an interface, creating an instance of the "widget host".
 *
 * some notes on widget rendering:
 * - Never flush immediately (exception for
 *   {@linkcode WidgetHost["getDrawLock"]|getDrawLock}), always do it next tick.
 * - Maximum of one `wait` call at once. When the expected time suddenly
 *   shrinks, the timer is rescheduled.
 * - When redrawing widget lines, three tricks are done to reduce flickering:
 *     1. Tell the terminal not to flicker (ansi.syncStart/syncEnd)
 *     2. A simple prefix-based diffing algorithm for skipping unchanged text
 *     3. Avoid clearing a line before redrawing it.
 *   Points 2 and 3 are used for terminals that are slow or do not support sync.
 */
export function headlessWidgetHost(env: HeadlessWidgetEnv): HeadlessWidgetHost {
  const { writeOutput, writeInteractive, now, wait, getSize } = env;
  type Cancel = ReturnType<typeof wait>;

  let timer: Cancel | null = null;

  let locks = 0;
  let redrawTime = 0;
  let lastFlush = 0;
  let buffer = "";
  const widgets: Widget[] = [];
  const internals: WidgetState[] = [];
  let lines: string[] = [];

  function redrawCallback() {
    timer = null;
    redrawTime = (lastFlush = now()) - 0.00001; // windows time precision workaround

    if (!lines.length && !widgets.length) {
      buffer && writeOutput(buffer);
      buffer = "";
      return;
    }

    const { columns, rows } = getSize();
    let newWidgetLines: string[] = [];
    let next = Infinity;
    if (widgets[0]) {
      for (let w = 0, { length } = widgets; w < length; w += 1) {
        const outText = UNWRAP(widgets[w]).format(lastFlush);
        if (!outText) {
          widgets.splice(w, 1);
          UNWRAP(internals.splice(w, 1)[0]).unsub?.();
          w -= 1;
          length -= 1;
          continue;
        }
        const rowsLeft = Math.max(1, rows - newWidgetLines.length - 1);
        if (rowsLeft === 1) break;
        const lines = outText.split("\n").slice(0, rowsLeft);
        newWidgetLines.push(
          ...lines.map((line) => ansi.trimToWidth(line, columns - 1)),
        );

        next = Math.min(next, UNWRAP(internals[w]).frameTime);
      }

      newWidgetLines = newWidgetLines.slice(0, rows - 1);
    }

    if (next < Infinity) redrawSoon(next);

    if (!newWidgetLines[0]) {
      if (lines.length) {
        let clearLinesTop = Math.min(
          lines.length,
          string.countNewlines(buffer),
        );
        writeInteractive(
          ansi.startOfLine +
            // skip up the shared widget space
            ansi.cursorUp(lines.length) +
            // clear the lines to contain `buffer`
            (ansi.clearFullLine + ansi.startOfNextLine)
              .repeat(clearLinesTop) +
            ansi.cursorUp(clearLinesTop),
        );
        lines = [];
      }
      buffer && writeOutput(buffer);
      buffer = "";
      return;
    }

    if (buffer) {
      // do not perform diffing since the entire screen is moving down
      // TODO: should i handle wrapping?
      let clearLinesTop = Math.min(
        lines.length,
        string.countNewlines(buffer),
      );
      const oldLines = lines.slice(clearLinesTop);
      writeInteractive(
        ansi.syncStart + ansi.startOfLine +
          // skip up the shared widget space
          ansi.cursorUp(lines.length - clearLinesTop + 1) +
          // clear the lines to contain `buffer`
          ansi.clearFullLine +
          (ansi.cursorUp(1) + ansi.clearFullLine)
            .repeat(clearLinesTop - 1),
      );
      // then write output lines on standard out
      writeOutput(buffer);
      writeInteractive(
        // the widget text
        newWidgetLines.map((newLine, i) =>
          (newLine.includes("\x1b") && !newLine.endsWith(ansi.reset)
            ? newLine + ansi.reset
            : newLine) +
          // clear rest of line if needed
          (oldLines[i] &&
              ansi.widthInTerminal(oldLines[i]) >
                ansi.widthInTerminal(newLine)
            ? ansi.clearToEndOfLine
            : "") +
          "\n"
        ).join("") + ansi.syncEnd,
      );
    } else {
      const clearLinesBottom = Math.min(
        lines.length,
        Math.max(0, lines.length - (newWidgetLines?.length ?? 0)),
      );
      writeInteractive(
        ansi.syncStart + ansi.startOfLine +
          // clear the bottom lines
          (clearLinesBottom
            ? (ansi.cursorUp(1) + ansi.clearToEndOfLine)
              .repeat(clearLinesBottom)
            : "") +
          // skip up the widget space
          ansi.cursorUp(lines.length - clearLinesBottom) +
          // the widget text
          newWidgetLines.map((newLine, i) =>
            (newLine.includes("\x1b") && !newLine.endsWith(ansi.reset)
              ? newLine + ansi.reset
              : newLine) +
            // clear rest of line if needed
            (lines[i] &&
                ansi.widthInTerminal(lines[i]) >
                  ansi.widthInTerminal(newLine)
              ? ansi.clearToEndOfLine
              : "") +
            "\n"
          ).join("") +
          ansi.syncEnd,
      );
    }
    lines = newWidgetLines;

    buffer = "";
  }

  function redrawSoon(ms: number) {
    if (locks > 0 || (ms === 0 && timer)) return;
    const newRedrawTime = now() + ms;
    if (timer) {
      if (redrawTime < newRedrawTime) return;
      timer(); // cancel previous
      timer = null;
    }
    redrawTime = newRedrawTime + 1;
    timer = wait(ms, redrawCallback);
  }

  function flushAndClear() {
    timer?.();
    timer = null;
    if (lines.length > 0) {
      // clear widgets
    }
    if (buffer.length > 0) writeOutput(buffer), buffer = "";
  }

  return {
    writeLine(chunk) {
      buffer += chunk + "\n";
      redrawSoon(0);
    },
    getDrawLock() {
      if (locks === 0) flushAndClear();
      locks += 1;
      return ts.defer(() => {
        locks -= 1;
        if (locks === 0) {
          if (buffer.length > 0) writeOutput(buffer), buffer = "";
          // TODO: reinit widget
        }
      });
    },
    startWidget(w) {
      if (!widgets.includes(w)) {
        const state: WidgetState = {
          next: 0,
          unsub: null,
          frameTime: 1000 / (w.fps ?? 0),
        };
        widgets.push(w);
        internals.push(state);
        state.unsub = w.onChange?.(() => {
          state.next = 0;
          redrawSoon(0);
        }) ?? null;
        redrawSoon(0);
      }
      return ts.defer(() => {
        const i = widgets.indexOf(w);
        widgets.splice(i, 1);
        UNWRAP(internals.splice(i, 1)[0]).unsub?.();
        redrawSoon(0);
      });
    },
    cancel() {
      flushAndClear();
    },
  };
}

const logColors = node.process?.stderr.isTTY ?? false;

let formatLine = /* @__PURE__ */ (() => {
  const fwo = node.builtin("util")?.formatWithOptions;
  if (fwo) return (...args: unknown[]) => fwo({ colors: logColors }, ...args);
  return (...args: unknown[]) =>
    args.map((arg) => {
      if (typeof arg === "string") return arg;
      try {
        return JSON.stringify(arg);
      } catch {
        return "[incompatible json " + typeof arg + "]";
      }
    }).join(" ");
})();

let withinDispatch = false;
let withinStackCapture = false;

const Scope = class Scope implements Scope {
  name: string | undefined;
  // TODO: this abstraction implementation has low performance. making every
  // scope define it's own dispatch is needed to correctly implement `tee`.
  // since it is possible to implement this in simple and non-recursive way, i
  // feel okay adding the `tee` API.
  #dispatches: DispatchFunction[] = [];
  #dispatch: DispatchFunction = (m) => this.#dispatches.forEach((cb) => cb(m));

  constructor(
    dispatch: (m: Message) => void,
    name: string | undefined = undefined,
  ) {
    this.name = name;
    this.#dispatches = [dispatch];
  }

  #log(level: Message["level"], args: unknown[]) {
    let frames;
    if (!withinStackCapture) {
      withinStackCapture = true;
      frames = stack.capture().slice(2);
      withinStackCapture = false;
    }
    const m = {
      level,
      scope: this.name,
      get text() {
        const value = formatLine(...args);
        Object.defineProperty(this, "text", { value });
        return value;
      },
      time: Date.now(),
      stack: frames,
      [originalLogArgs]: args,
    };
    if (withinDispatch) return void globalOutputFunction(m);
    withinDispatch = true;
    this.#dispatch(m);
    withinDispatch = false;
  }

  info: (...args: unknown[]) => void = (...args: unknown[]) => {
    this.#log("info", args);
  };
  warn: (...args: unknown[]) => void = (...args: unknown[]) => {
    this.#log("warn", args);
  };
  error: (...args: unknown[]) => void = (...args: unknown[]) => {
    this.#log("error", args);
  };
  log: (...args: unknown[]) => void = (...args: unknown[]) => {
    this.#log("debug", args);
  };
  debug: (...args: unknown[]) => void = (...args: unknown[]) => {
    this.#log("debug", args);
  };

  scoped(name: string): Scope {
    const current = this.name;
    return new Scope(
      this.#dispatch,
      name ? current ? `${current}/${name}` : name : current,
    );
  }

  tee(destination: DispatchFunction) {
    this.#dispatches.push(destination);
    return ts.defer(() =>
      this.#dispatches.splice(this.#dispatches.indexOf(destination), 1)
    );
  }
};

const globalWidgetHost = /* @__PURE__ */ (() => {
  // TODO; write this in a tree-shakable manner
  const { process } = node;
  if (!process || !process.stderr.isTTY) {
    // return a no-op
    let warned = false;
    return {
      writeLine: (line: string) => console.log(line),
      getDrawLock: () => ts.defer(() => {}),
      startWidget: (w: Widget) => {
        if (!warned) {
          console.warn(
            '"@clo/lib/log.ts"\'s startWidget was called in an environment ' +
              "that does not support the Node.js 'process' API. Widgets" +
              "will not be visible.",
          );
        }
        const close = w.onChange?.(() => {});
        return ts.defer(close ?? (() => {}));
      },
      cancel: () => {},
    };
  }
  const widget = headlessWidgetHost({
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

  // Make sure the default `console` will not interweave with widgets
  try {
    const console = globalThis.console as unknown as Record<string, Function>;
    for (const key of Object.keys(console)) {
      const fn = console[key];
      if (typeof fn === "function") {
        console[key] = function (...args: unknown[]) {
          using _ = getDrawLock();
          fn.apply(this, args);
        };
      }
    }
  } catch {}

  return widget;
})();

const levelToAnsi: Record<Message["level"], string> = {
  info: `${ansi.fgBlue}info`,
  warn: `${ansi.fgYellow}warn`,
  error: `${ansi.fgRed}error`,
  debug: `${ansi.dim}dbg`,
};

let globalOutputFunction!: DispatchFunction;
const globalLog = /* @__PURE__ */ (() => {
  const colors = node.process?.stderr.isTTY ?? false;
  globalOutputFunction = node.process
    // In Node.js, coordinate with the widget host
    ? ({ level, scope, text }) => {
      if (!text) return globalWidgetHost.writeLine("");
      const prefix = colors
        // colorful
        ? `${levelToAnsi[level]}${
          scope ? `(${scope})` : ""
        }${ansi.fgReset}${ansi.dim}:${ansi.reset} `
        // colorless
        : scope
        ? `${level}(${scope}): `
        : `${level}: `;
      globalWidgetHost.writeLine(prefix + text);
    }
    // Otherwise, forward to `console`
    : (m) => {
      let { level, [originalLogArgs]: args = [m.text], scope } = m;
      if (scope) {
        const arg0 = args[0];
        const prefix = `[${scope}]`;
        if (typeof arg0 === "string") args[0] = `${prefix} ${arg0}`;
        else args.unshift(prefix);
      }
      console[level](...args);
    };
  return new Scope(globalOutputFunction);
})();

export interface DispatchFunction {
  (message: Message): void;
}

import * as ansi from "lib/string/ansi.ts";
import * as node from "lib/node.ts";
import * as stack from "lib/log/stack.ts";
import * as string from "lib/string.ts";
import * as ts from "lib/ts.ts";
import { UNWRAP } from "lib/assert.ts";
