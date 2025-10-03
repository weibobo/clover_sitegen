/**
 * terminal widget rendering and logging is done by specifying all system APIs up front in an
 * interface, creating an instance of the widget host. `lib/log.ts` fufills
 * this interface with `node:process` and `globalThis`.
 *
 * this file is under heavy construction.
 * - I am happy with the overall API, likely no changes.
 * - There are certainly a lot of bugs.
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
 *
 * @module
 */

/** {@linkcode widgetHost}'s input takes terminal i/o as well as timing APIs */
export interface WidgetHostEnv {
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
  // onInput?(write: (bytes: Uint8Array | string) => void): () => void;
}

/** Returned by {@linkcode widgetHost} */
export interface WidgetHost {
  /**
   * no built-in prefix or formatting. ensures the text does not interweave
   * with widgets. data will be flushed in the next frame or when drawing is
   * unlocked.
   */
  writeLine(text: string): void;
  /**
   * while locked, no widgets will draw. prefer `writeLine`.
   * this lock is not exclusive.
   */
  getDrawLock(): ts.Dispose;
  /**
   * a widget is an interactive display that persists at the end
   * of the log. this can be used to implement status bars, progress
   * indicators, and other human i/o. only `format` is required.
   */
  startWidget(widget: log.Widget): ts.Dispose;
  /** stop all widgets and remove all timers. */
  cancel(): void;
}

interface WidgetState {
  frameTime: number;
  next: number;
  unsub: (() => void) | null;
}

/** Implement a widget host by providing an environment implementation. */
export function widgetHost(env: WidgetHostEnv): WidgetHost {
  const { writeOutput, writeInteractive, now, wait, getSize } = env;
  type Cancel = ReturnType<typeof wait>;

  let timer: Cancel | null = null;

  let locks = 0;
  let redrawTime = 0;
  let lastFlush = 0;
  let buffer = "";
  const widgets: log.Widget[] = [];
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

/** Input interface for {@linkcode logger} */
export interface LoggerOptions {
  /** Provide either a line writer or a log writer. */
  log: {
    writeLine: WidgetHost["writeLine"];
  } | {
    writeLog: (prefix: string, level: Level, ...args: unknown[]) => void;
  };
  colors: boolean;
}

/** Implement a logging scope by providing an environment interface. */
export function logger(env: LoggerOptions): log.Scope {
  const { colors, log } = env;
  const levels = colors
    ? [
      ansi.style(ansi.fgBlue, "info"),
      ansi.style(ansi.fgYellow, "warn"),
      ansi.style(ansi.fgRed, "error"),
    ] as const
    : ["info", "warn", "error"] as const;
  const colon = colors ? ansi.style(ansi.fgBrightBlack, ":") + " " : ": ";
  const logFn = "writeLog" in log
    ? log.writeLog
    : ((prefix: string, level: Level, ...args: unknown[]) => {
      if (args.length === 0) return log.writeLine("");
      const start = prefix
        ? prefix + (level > 0 ? levels[level] + colon : "")
        : (levels[level] + colon);
      // TODO: make a more general "inspect" function
      if (args[0] instanceof Error) {
        log.writeLine(start + stack.format(args[0], colors));
      } else {
        log.writeLine(start + util.format(...args));
      }
    });

  function scoped(name: string): log.Scope {
    const formatted = name ? name + colon : name;
    const fn = logFn.bind(null, formatted, 0) as Partial<log.Scope>;
    // TODO: repair
    fn.info = fn as log.Scope["info"];
    fn.debug = fn as log.Scope["info"];
    fn.log = fn as log.Scope["info"];
    fn.warn = logFn.bind(null, formatted, 1);
    fn.error = logFn.bind(null, formatted, 2);
    fn.scoped = createSubScope;
    Object.defineProperty(fn, "name", { value: name });
    return fn as log.Scope;
  }

  function createSubScope(this: log.Scope, name: string) {
    // @ts-ignore
    const { name: parent } = this;
    return scoped(parent ? parent + "/" + name : name);
  }

  return scoped("");
}

type Level = 0 | 1 | 2;

import * as ansi from "lib/string/ansi.ts";
import * as string from "lib/string.ts";
import * as ts from "lib/ts.ts";
import * as stack from "lib/log/stack.ts";
import * as util from "node:util";
import { UNWRAP } from "lib/assert.ts";
import type * as log from "lib/log.ts";
