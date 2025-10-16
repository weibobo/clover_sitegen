/**
 * a progress reporting API that allows creating CLI spinners and progress bars
 * that can be easily nested to visualize complex, parallel work. in addition
 * to providing rich feedback in the terminal, a headless {@linkcode Root} node
 * can be constructed, which can be used to bind to {@link formatHtml|the DOM}
 * or transmit progress information {@link encodeStream|across a network}.
 *
 * the progress API takes advantage of the `using` keyword to make nodes
 * scoped. the convention is to make functions take a {@linkcode Ref|progress.Ref},
 * to act as the destination for the sub-node.
 *
 * ```ts
 * async function doSomething(p: progress.Ref) {
 *   using node = p.start("my task");
 *   // ...
 *   await doSomethingElse(node); // node satisfies progress.Ref
 *   // ...
 * }
 * async function doSomethingElse(p: progress.Ref) {
 *   using node = p.start("my sub task");
 *   // ...
 * }
 *
 * doSomething(progress); // the progress module satisfies progress.Ref
 *
 * import * as progress from "@clo/lib/progress.ts";
 * ```
 *
 * in some cases, such as in `lib/subprocess/ffmpeg.ts`, it may make more sense
 * to pass in a pre-started node. the `ffmpeg` module, for example, uses the
 * starting text as a base title and decorates it with encoding stats.
 *
 * when using the top-level {@linkcode start|progress.start}, proper
 * integration is made with `lib/log.ts` so that the progress tree does not
 * intersect with regular log messages, as well as forwarding each
 * {@linkcode Node} custom logging scope to the global log, including any
 * custom redirections.
 *
 * this module is under construction. while i am happy with the overall API, it
 * needs more work and feature development.
 *
 * inspired by the [Zig Progress API](https://andrewkelley.me/post/zig-new-cli-progress-bar-explained.html).
 * @module
 */

/**
 * creates a new trackable unit of work, visible in the terminal as a spinner
 * that rests at the end of the log. if `estimate` is given, a progress bar is
 * shown.
 */
export function start(text: string, opts?: StartOptions): Node {
  return global.start(text, opts);
}

/**
 * a reference point to create sub-items. this interface is satisfied by
 * - the `progress` module itself
 * - a node recieved by `p.start("label")`
 * - a headless progress runner from `progress.headless()`
 *
 * prefer taking `Ref` as a function parameter, so that the function can be
 * started at the top level, or as a sub-task of an existing node.
 *
 * ```ts
 * function build(p: progress.Ref = progress) {
 *   using _ = p.start("build process");
 *   // ...
 * }
 * ```
 */
export interface Ref {
  /**
   * creates a new trackable unit of work as a child of this one.
   * when given an estimate, a progress bar is rendered.
   */
  start(text: string, opts?: StartOptions): Node;
}

/**
 * control for a progress nooe. all fields are primed with setters
 * to trigger ui dispatch automatically.
 */
export interface Node extends Ref, Disposable {
  /** end this Node or RootNode. ending collapses children */
  end(): void;

  /** one line of text display */
  text: string;
  /** number of items completed */
  value: number;
  /** when set above `0`, renders a progress bar */
  estimate: number;

  /** defaults to increasing by 1. hitting estimate calls end */
  inc(value?: number): void;

  /**
   * default `true`. `false` will hides a bar + printing estimate,
   * but preseving auto-end behavior of `inc`
   */
  showEstimate: boolean;
  /**
   * default `false`. when true, this progress item is hidden if
   * there are no children.
   */
  passive: boolean;
  /** default `false`. when true, this progress item is hidden */
  hidden: boolean;
  /** @deprecated requires re-work */
  maxHeight: null | number;

  /** specify sorting for children */
  sortChildren: ((a: ReadOnlyNode, b: ReadOnlyNode) => number) | null;

  /** A scoped logger set to output inline on this item. */
  readonly log: log.Scope;
}

/** Override the default field values of {@link Node} on creation. */
export interface StartOptions {
  /** number of items completed */
  value?: number | undefined | null;
  /** when set above `0`, renders a progress bar */
  estimate?: number | undefined | null;
  /**
   * default `true`. `false` will hides a bar + printing estimate,
   * but preseving auto-end behavior of `inc`
   */
  passive?: boolean | undefined | null;
  /** default `false`. when true, this progress item is hidden */
  hidden?: boolean | undefined | null;
  /**
   * default `true`. `false` will hides a bar + printing estimate,
   * but preseving auto-end behavior of `inc`
   */
  showEstimate?: boolean | undefined | null;
  /** @deprecated requires re-work */
  maxHeight?: number | undefined | null;
  /** specify sorting for children */
  sortChildren?: Node["sortChildren"] | undefined | null;
}

/**
 * A headless progress node. When the state of the tree changes, the `change`
 * event channel is emitted. Other events may be dispatched by the caller,
 * which is only useful when combining with `encodeStream` as that will
 * propagate custom events.
 *
 * The primary use case of custom `Root`s is to stream a task's progress over
 * a network or process IPC.
 * ```ts
 * // on the server
 * const serverRoot = new progress.Root();
 * const stream = progress.encodeStream(serverRoot); // -> ReadableStream
 *
 * performATask(serverRoot);
 *
 * // on the client
 * const clientRoot = progress.decodeStream(stream); // -> progress.Root
 * // a custom renderer uses the `change` event
 * clientRoot.on("change", (topLevelNodes) => {
 *   progress.formatHtml(topLevelNodes);
 * });
 * // a client with a TUI can use `attach`
 * progress.attach(clientRoot);
 * ```
 */
export class Root<Map extends RootEventMap = RootEventMap> extends Events<Map> {
  constructor(public delay = async.delay) {
    super();
    for (const event of rootEvents) {
      if (event !== "change") this.on(event, this.#emitChangeSoon);
    }
  }

  #active: Internal[] = [];

  /** This list of active items is immutable. */
  get active(): readonly ReadOnlyNode[] {
    return this.#active;
  }

  /**
   * creates a new trackable unit of work at the top level of this root.
   * when given an estimate, a progress bar is rendered.
   */
  start(text: string, opts?: StartOptions): Node {
    const [state, node] = newNode(this, text, opts);
    this.#active.push(state);
    this.emit("node-start", state, null);
    return node;
  }

  /**
   * end this root, as well as all children nodes. this emits the `end` event
   * with the provided value, JSON-serializing it if connected via
   * `encodeEventStream` or `encodeByteStream`.
   */
  end(result: unknown = undefined) {
    for (const active of this.#active) {
      this.emit("node-end", active);
    }
    this.#active.splice(0, this.#active.length);
    this.emit("end", result);
  }

  #debounce: async.Cancelable<void> | null = null;
  #emitChangeSoon = () => {
    if (this.#debounce) return;
    (this.#debounce = this.delay(1))
      .then(() => {
        this.#debounce = null;
        this.emit("change", this.#active);
      });
  };
}

/** A read-only version of {@linkcode Node} provided to renderers. */
export type ReadOnlyNode = Readonly<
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
  & {
    /** Unique identifier. Once the {@linkcode Node} is disposed, the key is reused. */
    key: number;
    logs: readonly log.Message[];
    /** Traverse down the tree. */
    children: readonly ReadOnlyNode[];
    /** Traverse up the tree. */
    parent: ReadOnlyNode | null;
  }
>;

/** Internal state is read-write. */
interface Internal extends ts.Writeable<ReadOnlyNode> {
  logs: log.Message[];
  children: Internal[];
  parent: Internal | null;
}

// TypeScript Test
void ((unknown: unknown) => {
  (unknown as Internal) satisfies ReadOnlyNode;
});

/** Constructs a linked `Node` and `Internal` that dispatch to `owner` */
function newNode<T extends RootEventMap>(
  owner: Root<T>,
  text: string,
  opts: StartOptions = {},
): [Internal, Node] {
  const state: Internal = {
    key: globalKeyPool.get(),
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
  };
  let detached = false;
  function end() {
    if (detached) return;
    globalKeyPool.recycle(state.key);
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
    // state.signal({ type: "end", title, logs: state.logs, state });
    state.logs = [];
  }
  function mutate(key: keyof ReadOnlyNode) {
    if (detached) return;
    const { parent } = state;
    parent?.sortChildren && parent.children.sort(parent.sortChildren);
    owner.emit("node-change", state, key);
  }
  const scope = log.headlessScope((m) => {
    if (detached) return owner.emit("node-detached-log", m);
    state.logs.push(m);
    owner.emit("node-change", state, "logs");
  });
  const binding: Node = {
    start(text, opts) {
      const [child, node] = newNode(owner, text, opts);
      state.children.push(child);
      child.parent = state;
      state.sortChildren && state.children.sort(state.sortChildren);
      owner.emit("node-start", child, state);
      owner.emit("node-change", state, "children");
      return node;
    },
    get text() {
      return state.text;
    },
    set text(value) {
      state.text = value;
      mutate("text");
    },
    get value() {
      return state.value;
    },
    set value(value) {
      state.value = value;
      mutate("value");
    },
    get estimate() {
      return state.estimate;
    },
    set estimate(value) {
      state.estimate = value;
      mutate("estimate");
    },
    get showEstimate() {
      return state.showEstimate;
    },
    set showEstimate(value) {
      state.showEstimate = value;
      mutate("showEstimate");
    },
    get passive() {
      return state.passive;
    },
    set passive(value) {
      state.passive = value;
      mutate("passive");
    },
    get hidden() {
      return state.hidden;
    },
    set hidden(value) {
      state.hidden = value;
      mutate("hidden");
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
      mutate("sortChildren");
    },
    inc(delta = 1) {
      state.value += delta;
      if (state.estimate > 0 && state.value >= state.estimate) {
        end();
      } else {
        mutate("value");
      }
    },
    log: scope,
    end: () => void end(),
    [Symbol.dispose]: () => void end(),
  };
  return [state, binding];
}

/** Convert the top level `ReadOnlyNode[]` into ANSI text. */
export function formatAnsi(now: number, list: readonly ReadOnlyNode[]): string {
  let out = "";
  for (const top of list) {
    if (top.passive && !hasChildren(top)) continue;
    out += renderMainLine(top, now, 0) + "\n";
    out += renderChildren(top, now, []);
  }
  return out.trimEnd();
}

const spinnerFps = 12.5;

const box = { tee: "├─ ", line: "│  ", langle: "└─ " };
const barChars = [" ", "▏", "▎", "▍", "▌", "▋", "▊", "▉"];
const fullBar = "█";
const spinner = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]
  .map((frame) => ansi.style(ansi.fgBlue, frame));

function renderMainLine(state: ReadOnlyNode, now: number, depth: number) {
  if (state.estimate && state.showEstimate) {
    return ansi.style(
      ansi.bgBrightBlack + ansi.fgBlue,
      formatUnicodeBar(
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

function hasChildren(states: ReadOnlyNode): boolean {
  return states.children.some((x) =>
    !x.hidden && (!x.passive || hasChildren(x))
  );
}

function renderChildren(state: ReadOnlyNode, now: number, depth: boolean[]) {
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
export function formatUnicodeBar(progress: number, width: number): string {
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

type RootEventMap = {
  "change": [rootNodes: readonly ReadOnlyNode[]];
  "node-start": [newNode: ReadOnlyNode, parentNode: ReadOnlyNode | null];
  "node-change": [node: ReadOnlyNode, key: keyof ReadOnlyNode];
  "node-end": [node: ReadOnlyNode];
  "node-detached-log": [msg: log.Message];
  "end": [result: unknown];
};

export const rootEvents: ReadonlySet<keyof RootEventMap> = new Set([
  "change",
  "node-start",
  "node-change",
  "node-end",
  "node-detached-log",
  "end",
]);

/** Create a `Root` that outputs its contents to a `headless.WidgetHost` */
export function attachToScreen(
  root: Root,
  { writeLine, startWidget }: Pick<
    headless.WidgetHost,
    "writeLine" | "startWidget"
  >,
): DisposableStack {
  const stack = new DisposableStack();

  let rerender: (() => void) | null = null;
  const widget: log.Widget = {
    format: (now) => root.active ? formatAnsi(now, root.active) : null,
    onChange: (cb) => (rerender = cb, () => rerender = null),
  };

  stack.use(root.on("change", (items) => {
    if (rerender) rerender();
    else if (items.length > 0) startWidget(widget);
  }));
  stack.use(root.on("node-detached-log", writeLine));
  stack.use(root.on("node-end", (node) => {
    let title = node.text;
    let p: ReadOnlyNode | null = node;
    while (p = p.parent) title = p.text + " / " + title;
    const { logs } = node;
    const count = `${logs.length} line${logs.length === 1 ? "" : "s"}`;
    const header = `[${count} from ${title}]`;
    writeLine(ansi.style(ansi.fgBrightBlack, header));
    writeLine(logs.join("\n"));
  }));

  return stack;
}

const header = /* @__PURE__ */ string.encodeUtf8("[clover's progress <3]");

/** the 'Content-Type' of {@linkcode encodeByteStream}'s return value */
export const binaryContentType = "application/x-clover-progress-binary";

/**
 * opaque but JSON-compatible serialized state, either containing the entire
 * progress tree or just a delta update. this data structure always be future
 * and backwards compatbile with changes to this library. if a breaking change
 * is made, the APIs in this file will be renamed.
 *
 * for details on the format, read the source of {@linkcode encodeEventStream} or
 * {@linkcode encodeByteStream}
 */
export type StreamEvent = Array<number | StreamNode | StreamCustomEvent>;
/** See {@linkcode StreamEvent} */
export interface StreamNode {
  k: DstKey;
  /** text, overwrite */
  t?: string | undefined;
  /** value, overwrite */
  v?: number | undefined;
  /** estimate, overwrite */
  e?: number | undefined;
  /** showEstimate, overwrite */
  s?: boolean | undefined;
  /** passive, overwrite */
  p?: boolean | undefined;
  /** logs, append */
  l?: log.Message[] | undefined;
  /** hidden, overwrite */
  h?: boolean | undefined;
  /** children, overwrite */
  c?: number[] | undefined;

  /* access to the underlying node is used by {@linkcode encodeByteStream} */
  [kNode]: ReadOnlyNode;
}
/** See {@linkcode StreamEvent} */
export interface StreamCustomEvent {
  /** custom event name */
  e: string;
  /** custom event payload */
  p: unknown;
}

/**
 * converts a {@linkcode Root|progress.Root} into an byte stream for
 * communicating progress over the process or network boundary. The output is a
 * raw binary payload that uses an extremely compact representation for the
 * nodes. If trying to transmit UTF-8, consider JSON-encoding {@linkcode encodeEventStream}
 *
 * This function is not use recursion.
 */
export function encodeByteStream(
  root: Root,
  throttleMs = 1000 / 30, /* 30fps */
): ReadableStream<Uint8Array> {
  const events = encodeEventStream(root, throttleMs);
  return events.pipeThrough(
    new TransformStream({ transform: streamEventToBytes }),
  );
}

/** Convert {@linkcode StreamEvent} into a byte payload. Mutates the input event. */
function streamEventToBytes(
  event: StreamEvent,
  writer: stream.WriteTarget,
) {
  using w = new stream.BufferedWriter(writer);

  const deleteCount = event.shift();
  ASSERT(typeof deleteCount === "number");

  const deletedNodes = event.splice(0, deleteCount);
  const changeNodes = event;

  w.u16(deleteCount);
  w.u16(changeNodes.length);

  for (const dstKey of deletedNodes) {
    ASSERT(typeof dstKey === "number");
    w.u16(dstKey);
  }

  for (const obj of changeNodes) {
    ASSERT(typeof obj === "object" && "k" in obj);
    const {
      [kNode]: { hidden, showEstimate, passive },
      k: key,
      t: text,
      v: value,
      e: estimate,
      l: logsAppend,
      c: childrenSet,
    } = obj;

    w.u16(key);
    w.u16(encodeDeltaFlags({
      hidden,
      passive,
      showEstimate,
      changedValue: value != null,
      changedEstimate: estimate != null,
      changedLogs: logsAppend != null,
      changedText: text != null,
      changedChildren: childrenSet != null,
    }));
    if (value != null) w.f64(value);
    if (estimate != null) w.f64(estimate);
    if (text != null) {
      const buf = string.encodeUtf8(text);
      w.u16(Math.min(buf.byteLength, u16Max)), w.write(buf.subarray(0, u16Max));
    }
    if (logsAppend?.length) {
      const logs = string.encodeUtf8(logsAppend);
      w.u32(logs.byteLength);
      w.write(logs);
    }
    if (childrenSet != null) {
      w.u16(Math.min(childrenSet.length, u16Max));
      for (const key of childrenSet) w.u16(key);
    }
  }

  // const { updated = [], started = [] } = Object.groupBy(
  //   changedNodes,
  //   ([node]) => keyMap.has(node.key) ? "updated" : "started",
  // );
  // if (started.length > 0) sendNewNodeNested(started.map((x) => x[0]));
  //
  // for (const [node, fields] of updated) {
  //   sendNodeWithFlags(UNWRAP(keyMap.get(node.key)), node, {
  //     changedValue: fields.has("value"),
  //     changedEstimate: fields.has("estimate"),
  //     changedText: fields.has("text"),
  //     changedLogs: fields.has("logs"),
  //     changedChildren: fields.has("children"),
  //   });
  // }

  w.flush();
}

// used in the implementation for encoding and decoding event streams
type SrcKey = number; // from the `root`
type DstKey = number & { dst: symbol }; // according to the stream

export function snapshotTreeState(root: Root): StreamEvent {
  // retrieve just one delta event without wiring up listeners
  const s = new Stream(root);
  return s.getDelta();
}

/** by listening to the event interface in {@linkcode Root},   */
class Stream {
  pool: KeyPool<DstKey> = new KeyPool();
  keyMap: Map<SrcKey, DstKey> = new Map();
  logsLength: WeakMap<ReadOnlyNode, number> = new WeakMap();
  changed = new Map<ReadOnlyNode, Set<keyof ReadOnlyNode>>();
  deleted = new Set<ReadOnlyNode>();

  constructor(public root: Root) {}

  getDelta() {
    const deleted = Array.from(this.deleted, (x) => this.keyMap.get(x.key))
      .filter((key): key is DstKey =>
        key != null ? (this.pool.recycle(key), true) : false
      );

    const { updated = [], started = [] } = Object.groupBy(
      this.changed,
      ([node]) => this.keyMap.has(node.key) ? "updated" : "started",
    );
    if (started.length > 0) {
      this.getStartingStreamNodes(started.map((x) => x[0]));
    }

    for (const [node, fields] of updated) {
      sendNodeWithFlags(UNWRAP(keyMap.get(node.key)), node, {
        changedValue: fields.has("value"),
        changedEstimate: fields.has("estimate"),
        changedText: fields.has("text"),
        changedLogs: fields.has("logs"),
        changedChildren: fields.has("children"),
      });
    }

    const payload: StreamEvent = [
      deleted.length,
      ...deleted,
      // TODO:
    ];

    this.deleted.clear();
    this.changed.clear();

    return payload;
  }

  /** input array is mutated */
  beginNodesDepthFirst(nodes: ReadOnlyNode[]) {
    const depthFirst: ReadOnlyNode[] = [];
    const unique = new Set<ReadOnlyNode>();
    let next: ReadOnlyNode | undefined;
    const out: StreamNode[] = [];
    while (next = nodes.shift()) {
      if (unique.has(next)) continue;
      unique.add(next);
      nodes.push(...next.children);
      depthFirst.unshift(next);
    }
    while (next = depthFirst.shift()) {
      if (!this.keyMap.has(next.key)) return out.push(this.beginNode(next));
    }
  }

  beginNode(node: ReadOnlyNode): StreamNode {
    const k = this.pool.get();
    this.keyMap.set(node.key, k);
    const logsLength = this.logsLength.get(node) ?? 0;
    return {
      k,
      v: node.value !== 0 ? node.value : undefined,
      e: node.estimate !== 0 ? node.estimate : undefined,
      t: node.text.length > 0 ? node.text : undefined,
      l: node.logs.length > logsLength
        ? (this.logsLength.set(node, node.logs.length),
          node.logs.slice(logsLength))
        : undefined,
      c: node.children.length > 0
        ? node.children.map(({ key }) => UNWRAP(this.keyMap.get(key)))
        : undefined,
      p: node.passive === true ? true : undefined,
      s: node.showEstimate === false ? false : undefined,
      h: node.hidden === true ? true : undefined,
      [kNode]: node,
    };
  }
}

/**
 * Converts a {@linkcode Root|progress.Root} into an object stream
 * for communicating progress over the process or network boundary.
 * This function is not use recursion.
 */
export function encodeEventStream(
  root: Root,
  throttleMs = 1000 / 30, /* 30fps */
): ReadableStream<StreamEvent> {
  const stack = new DisposableStack();
  const s = new Stream(root);

  // let timer: async.Cancelable<void> | null = null;
  // function emitSoon() {
  //   if (timer) return;
  //   (timer = root.delay(throttleMs)).then(emitUpdate);
  // }
  //
  // function emitUpdate() {
  //   timer = null;
  // }

  return new ReadableStream({
    start(controller) {
      controller.enqueue(s.getDelta());

      stack.use(root.on("node-start", (newNode) => {
        s.changed.set(newNode, new Set());
        emitSoon();
      }));
      stack.use(root.on("node-change", (node, key) => {
        let set = s.changed.get(node);
        if (!set) s.changed.set(node, set = new Set());
        set.add(key);
        emitSoon();
      }));
      stack.use(root.on("node-end", (node) => {
        s.changed.delete(node);
        s.deleted.add(node); // handle add and remove in same frame
        emitSoon();
      }));
      stack.defer(() => {
        if (timer) timer.cancel();
        s.changed.clear();
        s.deleted.clear();
      });
    },
    async pull(controller) {
      await waitMinimumTime;
      await waitForAvailableUpdate;
      controller.enqueue(s.getDelta());
    },
    cancel() {
      stack.dispose();
    },
  }, { highWaterMark: 0 });
}

/**
 * Returned from `decodeStream`, a `Root` with a `close`
 * function to cancel the underlying string.
 */
export class CancelableRoot extends Root implements Disposable {
  close: ts.VoidFunction;

  constructor(close: () => void) {
    super();
    this.close = close;
    this[Symbol.dispose] = close;
  }

  [Symbol.dispose]() {
    this.close();
  }
}

export function decodeStream(encoded: ReadableStream): CancelableRoot {
  const ctrl = new AbortController();
  const root = new CancelableRoot(ctrl.abort.bind(ctrl));
  const { signal } = ctrl;
  (async () => {
    using r = new stream.BufferedReader(encoded);
    if (signal.aborted) return;

    // header
    {
      const readHeader = await r.readExactOrThrow(header.byteLength);
      if (!header.every((value, index) => value === readHeader[index])) {
        throw new Error(
          `Header mismatch: read ${
            JSON.stringify(string.decodeUtf8(readHeader))
          }`,
        );
      }
    }
  })().then(() => {
    if (signal.aborted) encoded.cancel();
  }).catch((err) => {
    // TODO: how to push this error upwards.
    console.error(err);
  });
  return root;
}

interface DeltaFlags {
  // the new status is always present since it's one bit
  hidden: boolean;
  passive: boolean;
  showEstimate: boolean;

  // for each packet that changed it stores out of line
  changedValue: boolean;
  changedEstimate: boolean;
  changedLogs: boolean;
  changedText: boolean;
  changedChildren: boolean;

  futureProofingPacket: boolean;
}

function encodeDeltaFlags(node: Partial<DeltaFlags>) {
  return (
    (node.hidden ? 1 << 0 : 0) +
    (node.passive ? 1 << 1 : 0) +
    (node.showEstimate ? 1 << 2 : 0) +
    (node.changedValue ? 1 << 3 : 0) +
    (node.changedEstimate ? 1 << 4 : 0) +
    (node.changedLogs ? 1 << 6 : 0) +
    (node.changedText ? 1 << 7 : 0) +
    (node.changedChildren ? 1 << 8 : 0)
  );
}

function decodeDeltaFlags(flags: number) {
  return {
    hidden: (flags & 1 << 0) !== 0,
    passive: (flags & 1 << 1) !== 0,
    showEstimate: (flags & 1 << 2) !== 0,
    changedValue: (flags & 1 << 3) !== 0,
    changedEstimate: (flags & 1 << 4) !== 0,
    changedLogs: (flags & 1 << 6) !== 0,
    changedText: (flags & 1 << 7) !== 0,
    changedChildren: (flags & 1 << 8) !== 0,
    futureProofingPacket: (flags & 1 << 9) !== 0,
  };
}

class KeyPool<T extends number> {
  next = 1 as T;
  old: T[] = [];

  get() {
    const existing = this.old.shift();
    if (existing) return existing as T;
    const next = this.next = this.next + 1 as T;
    return next as T;
  }

  recycle(k: T) {
    this.old.push(k);
  }
}

const u16Max = 0xffff;
const kNode = Symbol();

const globalKeyPool = new KeyPool<SrcKey>();

const global =
  /** @__PURE__ */ ((root = new Root()) => (attachToScreen(root, log), root))();

import * as stream from "lib/stream.ts";
import * as async from "lib/async.ts";
import * as process from "node:process";
import * as log from "lib/log.ts";
import * as headless from "lib/log/headless.ts";
import * as ansi from "lib/string/ansi.ts";
import * as ts from "lib/ts.ts";
import * as string from "lib/string.ts";
import { ASSERT, UNWRAP } from "lib/assert.ts";
import { Events } from "./Events.ts";
import type { EventStream } from "dashjs";
