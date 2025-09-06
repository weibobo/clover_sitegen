// This file is under heavy construction.
//
// A progress tree based on my past uses with clover console v3 and the Zig
// Progress API. Pass `Progress` to functions which should track progress,
// calling `.start()` to create child items. Or, multiple top-level progress
// bars can be created with the singleton's `start()` function.
import * as self from "./progress.ts";
self satisfies Ref; // prove you can use the namespace import as a `Progress`

/**
 * creates a new trackable unit of work as a child of this one.
 * when given an estimate, a progress bar is rendered.
 */
export function start(text: string, opts?: StartOptions): Node {
  const [state, node] = newNode(text, opts);
  globalState.push(state);
  state.signal = topLevelSignaler;
  if (rerender) rerender();
  else log.startWidget(globalWidget);
  return node;
}

export interface Ref {
  /**
   * creates a new trackable unit of work as a child of this one.
   * when given an estimate, a progress bar is rendered.
   */
  start(text: string, opts?: StartOptions): Node;
}

export interface Node extends Ref {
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
  // /** signal that there will be a failure without ending the node */
  // pendingFail(): void;
  // /** end this node with a failure */
  // endFail(): void;

  [Symbol.dispose](): void;
}

export interface StartOptions {
  estimate?: number | undefined | null;
}

/** a node that satisfies the api */
const nullNode: Node =
  (function start(text: string, { estimate }: StartOptions = {}): Node {
    return {
      start,
      text,
      value: 0,
      estimate: estimate ?? 0,
      showEstimate: true,
      passive: false,
      maxHeight: null,
      sortChildren: null,
      inc() {
        this.value += 1;
      },
      log: log.scoped(""),
      end() {},
      [Symbol.dispose]() {},
    };
  })("root");

export { nullNode as null };

type SortNode =
  & Pick<
    Node,
    | "text"
    | "value"
    | "estimate"
    | "passive"
    | "showEstimate"
    | "sortChildren"
  >
  & { children: SortNode[] };

type Signal = "draw" | "end" | "endFail" | "pendingFail";
interface State extends SortNode {
  logs: string[];
  children: State[];
  parent: State | null;
  signal(signal: Signal): void;
}

function newNode(text: string, { estimate }: StartOptions = {}): [State, Node] {
  const state: State = {
    text,
    value: 0,
    estimate: estimate ?? 0,
    showEstimate: true,
    passive: false,
    logs: [],
    children: [],
    parent: null,
    sortChildren: null,
    signal() {
      throw new Error("no signaler");
    },
  };
  function end() {
    if (!state.parent) return;
    const i = state.parent.children.indexOf(state);
    if (i === -1) return;
    state.signal("draw");
    state.parent.children.splice(i, 1);
    state.parent = null;
  }
  function mutate() {
    const { parent } = state;
    parent?.sortChildren && parent.children.sort(parent.sortChildren);
    state.signal("draw");
  }
  const scope = headless.logger({
    log: {
      writeLine(line) {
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

let rerender: (() => void) | null = null;
let globalTimer: ts.Interval | null = null;
const globalWidget: log.Widget = {
  format(now) {
    let out = "";
    for (const top of globalState) {
      if (top.passive && top.children.length === 0) continue;
      out += renderMainLine(top, now, 0) + "\n";
      out += renderChildren(top, now, []);
    }
    return out.trimEnd();
  },
  onChange(cb) {
    //const globalTimer = setInterval(cb, 1000 / spinnerFps);
    //if ("unref" in globalTimer) (globalTimer.unref as () => void)();
    rerender = cb;
    return () => {
      globalTimer != null && clearInterval(globalTimer);
      rerender = null;
    };
  },
};
const globalState: State[] = [];

function renderMainLine(state: State, now: number, depth: number) {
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

function renderChildren(state: State, now: number, depth: boolean[]) {
  let maxHeight = 25; // TODO:
  let truncated = 0;
  let out = "";
  const { children } = state;
  if (children.length === 0) return "";
  for (let i = 0, { length } = children; i < length; i += 1) {
    const child = children[i];
    if (child.passive && child.children.length === 0) continue;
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
export function getUnicodeBar(progress: number, width: number) {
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

function topLevelSignaler(this: State, signal: Signal) {
  if (signal === "draw") {
    rerender?.();
  }
}

import * as ts from "../ts.ts";
import * as log from "../term.ts";
import * as headless from "../term/headless.ts";
import * as ansi from "./ansi.ts";
import * as string from "../string.ts";
