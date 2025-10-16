// For those coming from my blog, check out this video
//  -> https://paperclover.net/file/2025/file%20scanner.mp4?view=embed
//
// There is some massive rework pending on this file, check out the PR
//  -> https://git.paperclover.net/clo/sitegen/pulls/48
//
// This file is under heavy construction.
// - I am happy with the overall design
//   - Will rename things
//   - Will be re-working the entire module to have a headless
//     core, but still leaving the top level `start` function.
// - There are an overwhelming amount of bugs
//
// a progress tree based on my past uses with clover console v3 and the Zig
// `Progress` API. Pass `Ref` to functions which should track progress, calling
// `.start()` to create child items. Or, multiple top-level progress bars can
// be created with the singleton's `start()` function.

/**
 * creates a new trackable unit of work as a child of this one.
 * when given an estimate, a progress bar is rendered.
 */
export function start(text: string, opts?: StartOptions): Node {
  return global.start(text, opts);
}

export interface Ref {
  /**
   * creates a new trackable unit of work as a child of this one.
   * when given an estimate, a progress bar is rendered.
   */
  start(text: string, opts?: StartOptions): Node;
}

export interface Node extends Ref, Disposable {
  /** reactive */
  text: string;
  /** reactive */
  value: number;
  /** reactive */
  estimate: number;
  /**
   * reactive, default `true`. `false` will hides a bar + printing estimate,
   * but preseving auto-end behavior of `inc`
   */
  showEstimate: boolean;
  /**
   * reactive, default `false`. when true, this progress item is hidden if
   * there are no children.
   */
  passive: boolean;
  /**
   * reactive, default `false`. when true, this progress item is hidden
   */
  hidden: boolean;
  /** reactive. null means decide based on nested depth + terminal height */
  maxHeight: null | number;
  /** reactive. specify sorting for children */
  sortChildren: ((a: SortNode, b: SortNode) => number) | null;

  /** defaults to increasing by 1. hitting estimate calls end */
  inc(value?: number): void;

  /** A scoped logger set to output inline to this item. */
  log: log.Scope;

  /** end this Node or RootNode. ending collapses children */
  end(): void;
}

export interface StartOptions {
  value?: number | undefined | null;
  estimate?: number | undefined | null;
  passive?: boolean | undefined | null;
  hidden?: boolean | undefined | null;
  showEstimate?: boolean | undefined | null;
  maxHeight?: number | undefined | null;
  sortChildren?: Node["sortChildren"] | undefined | null;
}

/** a valid `Node` without any output */
const nullNode: Node = /* @__PURE__ */
  (function start(text: string, opts?: StartOptions): Node {
    const node = newNode(text, opts)[1];
    node.start = start;
    node.log = log.scoped("");
    return node;
  })("root");

export { nullNode as null };

export type SortNode =
  & Pick<
    Node,
    | "text"
    | "value"
    | "estimate"
    | "passive"
    | "hidden"
    | "showEstimate"
    | "sortChildren"
  >
  & { children: SortNode[] };

export interface Internal extends SortNode {
  logs: string[];
  children: Internal[];
  parent: Internal | null;
  signal(msg: Signal): void;
}

type Signal =
  | "draw"
  | { type: "end"; title: string; logs: string[]; state: Internal }
  | { type: "line"; line: string };

function newNode(
  text: string,
  opts: StartOptions = {},
): [Internal, Node] {
  const state: Internal = {
    text,
    value: opts.value ?? 0,
    estimate: opts.estimate ?? 0,
    showEstimate: opts.showEstimate ?? true,
    passive: opts.passive ?? false,
    hidden: opts.hidden ?? false,
    logs: [],
    children: [],
    parent: null,
    sortChildren: opts.sortChildren ?? null,
    signal() {
      throw new Error("no signaler");
    },
  };
  let detached = false;
  function end() {
    if (detached) return;
    let title = state.text;
    if (state.parent) {
      const i = state.parent.children.indexOf(state);
      ASSERT(i !== -1);
      let p: Internal | null = state;
      while (p = p.parent) title = p.text + " / " + title;
      state.parent.children.splice(i, 1);
      state.parent = null;
      detached = true;
    }
    state.signal({ type: "end", title, logs: state.logs, state });
    state.logs = [];
  }
  function mutate() {
    const { parent } = state;
    parent?.sortChildren && parent.children.sort(parent.sortChildren);
    state.signal("draw");
  }
  const scope = headless.logger({
    log: {
      writeLine(line) {
        if (detached) return state.signal({ type: "line", line });
        state.logs.push(...line.split("\n"));
        state.signal("draw");
      },
    },
    colors: process.stderr.isTTY,
  });
  const binding: Node = {
    start(text, opts) {
      const [child, node] = newNode(text, opts);
      state.children.push(child);
      state.sortChildren && state.children.sort(state.sortChildren);
      child.parent = state;
      child.signal = state.signal;
      state.signal("draw");
      return node;
    },
    get text() {
      return state.text;
    },
    set text(value) {
      state.text = value;
      mutate();
    },
    get value() {
      return state.value;
    },
    set value(value) {
      state.value = value;
      mutate();
    },
    get estimate() {
      return state.estimate;
    },
    set estimate(value) {
      state.estimate = value;
      mutate();
    },
    get showEstimate() {
      return state.showEstimate;
    },
    set showEstimate(value) {
      state.showEstimate = value;
      mutate();
    },
    get passive() {
      return state.passive;
    },
    set passive(value) {
      state.passive = value;
      mutate();
    },
    get hidden() {
      return state.hidden;
    },
    set hidden(value) {
      state.hidden = value;
      mutate();
    },
    maxHeight: null,
    // get maxHeight() {
    //   return state.maxHeight;
    // },
    // set maxHeight(value) {
    //   state.maxHeight = value;
    //   mutate();
    // },
    get sortChildren() {
      return state.sortChildren;
    },
    set sortChildren(value) {
      state.sortChildren = value;
      value && state.children.sort(value);
      state.signal("draw");
    },
    inc(delta = 1) {
      state.value += delta;
      if (state.estimate > 0 && state.value >= state.estimate) {
        end();
      } else {
        mutate();
      }
    },
    log: scope,
    end: () => void end(),
    [Symbol.dispose]: () => void end(),
  };
  return [state, binding];
}

function formatProgress(now: number, list: Internal[]): string {
  let out = "";
  for (const top of list) {
    if (top.passive && !hasChildren(top)) continue;
    out += renderMainLine(top, now, 0) + "\n";
    out += renderChildren(top, now, []);
  }
  return out.trimEnd();
}

/** These functions are used to test `lib/progress` */
export namespace internals {
  export function node(
    text: string,
    props: Partial<Internal>,
    children: Internal[],
  ): Internal {
    const [node] = newNode(text);
    Object.assign(node, props);
    node.children.push(...children);
    return node;
  }
  export const format = formatProgress;
}

const spinnerFps = 12.5;

const box = {
  tee: "├─ ",
  line: "│  ",
  langle: "└─ ",
};
const barChars = [" ", "▏", "▎", "▍", "▌", "▋", "▊", "▉"];
const fullBar = "█";
const spinner = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]
  .map((frame) => ansi.style(ansi.fgBlue, frame));

function renderMainLine(state: Internal, now: number, depth: number) {
  if (state.estimate && state.showEstimate) {
    return ansi.style(
      ansi.bgBrightBlack + ansi.fgBlue,
      getUnicodeBar(
        state.value / state.estimate,
        Math.max(4, depth > 0 ? 12 : 25),
      ),
    ) +
      ` [${state.value}/${state.estimate}] ` + state.text;
  }
  const frame = Math.floor(now / (1000 / spinnerFps)) % spinner.length;
  return (depth === 0 ? spinner[frame] + " " : "") +
    (state.value > 0 ? `[${state.value}] ` : "") + state.text;
}

function hasChildren(states: Internal): boolean {
  return states.children.some((x) =>
    !x.hidden && (!x.passive || hasChildren(x))
  );
}

function renderChildren(state: Internal, now: number, depth: boolean[]) {
  let maxHeight = 50; // TODO:
  let truncated = 0;
  let out = "";
  let { children } = state;
  children = children.filter((x) =>
    !x.hidden && (!x.passive || hasChildren(x))
  );
  if (children.length === 0) return "";
  for (let i = 0, { length } = children; i < length; i += 1) {
    const child = UNWRAP(children[i]);
    let item = "";
    const left = depth.map((x) => x ? box.line : "   ").join("");
    item += left + (i === length - 1 && !truncated ? box.langle : box.tee);
    item += renderMainLine(child, now, 1 + depth.length) + "\n";
    item += renderChildren(child, now, depth.concat(i < length - 1));
    const h = string.countNewlines(item);
    if (h > maxHeight) {
      truncated += 1;
      continue;
    }
    const logLines = child?.logs.slice(-Math.min(3, maxHeight)) ?? [];
    for (const line of logLines) {
      item += left + box.line + " " + ansi.style(ansi.fgBrightBlack, ">") +
        " " + line + "\n";
    }
    maxHeight -= h + logLines.length;
    out += item;
  }
  if (truncated) {
    out += depth.map((x) => x ? box.line : "   ").join("") + box.langle;
    out += ansi.style(ansi.fgBrightBlack, `[${truncated} more]`);
  }
  return out;
}

/**
 * This function is derived from an old program I wrote back in 2020 called `f`
 * which did ffmpeg handling. It is probably one of the coolest progress bars
 * ever imagined.
 */
export function getUnicodeBar(progress: number, width: number): string {
  if (progress >= 1) return fullBar.repeat(width);
  if (progress <= 0 || Number.isNaN(progress)) return " ".repeat(width);

  const wholeWidth = Math.floor(progress * width);
  const remainderWidth = (progress * width) % 1;
  const partWidth = Math.floor(remainderWidth * 8);
  let partChar = barChars[partWidth];
  if (width - wholeWidth - 1 < 0) partChar = "";

  const fill = fullBar.repeat(wholeWidth);
  const empty = " ".repeat(width - wholeWidth - 1);

  return fill + partChar + empty;
}

/** Run a progress tree without a dependency on a TTY */
export class Headless {
  constructor(
    /**
     * `startWidget` is only ever called from `start`
     * `writeLine` is used for logs from completed nodes
     */
    public env: Pick<headless.WidgetHost, "writeLine" | "startWidget">,
  ) {}

  active: Internal[] = [];

  start(text: string, opts?: StartOptions): Node {
    const [state, node] = newNode(text, opts);
    this.active.push(state);
    state.signal = this.#signal;
    const rerender = this.#rerender;
    if (rerender) rerender();
    else log.startWidget(this.widget);
    return node;
  }

  widget: log.Widget = {
    format: (now) => formatProgress(now, this.active),
    onChange: (
      rerender,
    ) => (this.#rerender = rerender, () => this.#rerender = null),
  };

  #rerender?: (() => void) | null;
  #signal = (msg: Signal) => {
    if (msg === "draw") this.#rerender?.();
    else if (msg.type === "line") this.env.writeLine(msg.line);
    else if (msg.type === "end") {
      const indexOfActive = this.active.indexOf(msg.state);
      if (indexOfActive !== -1) this.active.splice(indexOfActive, 1);
      if (msg.logs.length === 0) {
        this.#rerender?.();
        return;
      }
      const { logs } = msg;
      const count = `${logs.length} line${logs.length === 1 ? "" : "s"}`;
      const header = `[${count} from ${msg.title}]`;
      this.env.writeLine(ansi.style(ansi.fgBrightBlack, header));
      this.env.writeLine(msg.logs.join("\n"));
    }
  };
}

const global = /** @__PURE__ */ new Headless(log);

import * as process from "node:process";
import * as log from "lib/log.ts";
import * as headless from "lib/log/headless.ts";
import * as ansi from "lib/string/ansi.ts";
import * as string from "lib/string.ts";
import { ASSERT, UNWRAP } from "lib/assert.ts";
