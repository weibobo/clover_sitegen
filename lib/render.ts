/**
 * Clover's rendering engine is the backbone of her website generator. It
 * converts objects and components (functions returning {@linkcode Node}) into
 * HTML. the engine is simple, self-contained, and easily extendable.
 *
 * extensions to the rendering engine can made via {@linkcode Context}. for
 * example, 'sitegen' uses a context to track needed client scripts without
 * introducing patches to {@linkcode State}.
 *
 * the easiest way to start is with the JSX adapter `./jsx-runtime.ts` and the
 * synchronous rendering function {@linkcode sync|render.sync}:
 *
 * ```tsx
 * import * as render from "@clo/lib/render.ts";
 * console.info(render.sync(<h1>good morning</h1>));
 * // jsx is equivilent to:
 * console.info(render.sync(render.element("h1", { children: "good morning" })));
 * ```
 *
 * NOTE: This module is not production ready, but it is in use at https://paperclover.net
 *
 * @module
 */

/** convert a UI description into a string synchronously.
 *  optional `context` argument pre-populates render context. */
export function sync(node: Node, contexts?: ContextValue[]): Result {
  const state = init(false, contexts ?? []);
  const resolved = resolveNode(state, node);
  return { text: stringifyNode(resolved), context: state.context };
}

/** convert a UI description into a string asynchronously.
 *  optional `context` argument pre-populates render context. */
export function async(node: Node, contexts?: ContextValue[]): Promise<Result> {
  const state = init(true, contexts ?? []);
  const resolved = resolveNode(state, node);
  const { context } = state;
  if (!state.async) {
    return Promise.resolve({ text: stringifyNode(resolved), context });
  }
  const { resolve, reject, promise } = Promise.withResolvers<Result>();
  state.asyncDone = () => {
    const { rejections } = state;
    if (!rejections) return resolve({ text: stringifyNode(resolved), context });
    if (rejections.length === 1) return reject(rejections[0]);
    return reject(new AggregateError(rejections));
  };
  return promise;
}

interface Result {
  /** HTML/XML/RSS Text*/
  text: string;
  /** For use with {@linkcode Context}. */
  context: Map<Context, object>;
}

/**
 * mechanism for extending the rendering engine by providing the component tree
 * with a shared context.
 *
 * ```tsx
 * const exampleContext = new render.Context(() => ({ count: 0 }));
 *
 * function Write({ add }) {
 *   const example: { count: number } = exampleContext.get()
 *   example.count += add;
 *   return null;
 * }
 * function Read() {
 *   const { count } = exampleContext.get()
 *   return `Value is: ${count}`;
 * }
 *
 * render.sync([
 *   <Write add={12} />
 *   <Write add={30} />
 *   <Read />
 * ]); // -> "Value is: 42"
 * ```
 */
export class Context<T extends object = object> {
  #default: (() => T) | null;

  constructor(init?: () => T) {
    this.#default = init ?? null;
  }

  /**
   * Allow pre-populating a render's context
   *
   * ```tsx
   * const state = exampleContext.init({ count: 5 });
   * void render.sync(<Write add={5} />, [state]);
   * state.count; // 10
   * ```
   */
  init(value: T | void): ContextValue<T> {
    value ??= UNWRAP(this.#default)();
    (value as ContextValue<T>)[kContext] = this;
    return value as ContextValue<T>;
  }

  /**
   * retrieve the context value from
   * - passing `undefined`, retrieves from current render
   * - passing a `Result`, typesafe access
   *
   * due to the implementation using simple global state, this function will
   * not work within `async` components.
   */
  get(result: Result): T | null;
  get(): T;
  get(result?: Result): T | null {
    if (result) return (result.context.get(this) ?? null) as T | null;
    const { context } = UNWRAP(current, "Not in an active render.");
    let value = (context.get(this) ?? null) as T | null;
    if (!value) {
      const init = this.#default;
      context.set(this, value = UNWRAP(init, "No init function")());
    }
    return value;
  }
}

export type ContextValue<T extends object = object> = T & {
  [kContext]: Context<T>;
};

/** the global state */
export let current: State | null = null;

/** set the global state */
export function setCurrent(r: State | null) {
  current = r ?? null;
}

/** inline HTML into a render without escaping it */
export function raw(node: ResolvedNode): Raw {
  return [kRaw, node];
}

/** constructs {@linkcode Element} */
export function element(
  type: Element[1],
  attrs: Element[2] = {},
  source?: SrcLoc,
): Element {
  return source ? [kElement, type, attrs, "", source] : [kElement, type, attrs];
}

/** constructs {@linkcode ResolvedElement} */
export function resolvedElement(
  type: ResolvedElement[1],
  attrs: ResolvedElement[2],
  children: ResolvedElement[3],
): ResolvedElement {
  return [kElement, type, attrs, children];
}

/** internal global state while rendering */
export interface State {
  /**
   * set to '-1' if rendering synchronously
   * number of async promises the render is waiting on.
   */
  async: number | -1;
  asyncDone: null | (() => void);
  /** when components reject, those are collected here */
  rejections: unknown[] | null;
  context: Map<Context, object>;
}

/** `Node` represents a webpage that can be "rendered' into HTML. */
export type Node =
  | number
  | string // Escape HTML
  | Node[] // Concat
  | Element // Stringify
  | Raw // Insert
  | Promise<Node> // Await
  // Ignore
  | (undefined | null | boolean);
/** `Element` represents a component call or HTML element. */
export type Element = [
  tag: typeof kElement,
  type: string | Component,
  attrs: Record<string, unknown>,
  _?: "", // contents
  source?: SrcLoc,
];
export type Raw = [tag: typeof kRaw, html: ResolvedNode];
/**
 * components must return a value; 'undefined' is prohibited here
 * to avoid functions that are missing a return statement.
 */
export type Component = (attrs: Record<any, any>) => Exclude<Node, undefined>;
/** emitted by JSX runtime */
export interface SrcLoc {
  fileName: string;
  lineNumber: number;
  columnNumber: number;
}

/**
 * resolution narrows the type {@linkcode Node} into {@linkcode ResolvedNode}.
 * Async trees are marked in {@linkcode State}. This operation performs
 * everything besides the final string concatenation. This function is agnostic
 * across {@linkcode async}/{@linkcode sync} modes.
 */
export function resolveNode(r: State, node: unknown): ResolvedNode {
  if (!node && node !== 0) return ""; // falsy, non numeric
  if (typeof node !== "object") {
    if (node === true) return ""; // booleans are ignored
    if (typeof node === "string") return escapeHtmlContent(node);
    if (typeof node === "number") return String(node); // no escaping ever
    if (typeof node === "symbol" && node.toString() === kElement.toString()) {
      throw new Error(`There are two instances of Clover SSR loaded!`);
    }
    throw new Error(`Cannot render ${inspect(node)} to HTML`);
  }
  if (node instanceof Promise) {
    if (r.async === -1) {
      throw new Error(`Asynchronous rendering is not supported here.`);
    }
    const placeholder: InsertionPoint = [null];
    r.async += 1;
    node
      .then((result) => void (placeholder[0] = resolveNode(r, result)))
      // Intentionally catching errors in `resolveNode`
      .catch((e) => (r.rejections ??= []).push(e))
      .finally(() => {
        if (--r.async == 0) {
          if (r.asyncDone == null) throw new Error("r.asyncDone == null");
          r.asyncDone();
          r.asyncDone = null;
        }
      });
    // This lie is checked with an assertion in `renderNode`
    return placeholder as [ResolvedNode];
  }
  if (!Array.isArray(node)) {
    throw new Error(`Invalid node type: ${inspect(node)}`);
  }
  const type = node[0];
  if (type === kElement) {
    const { 1: tag, 2: attrs } = node;
    if (typeof tag === "function") {
      current = r;
      try {
        return resolveNode(r, tag(attrs));
      } catch (e) {
        const { 4: src } = node;
        if (e && typeof e === "object") (e as { src?: string }).src ??= src;
        throw e;
      } finally {
        current = null;
      }
    }
    if (typeof tag !== "string") throw new Error("Unexpected " + inspect(type));
    const children = attrs?.children;
    if (children) return [kElement, tag, attrs, resolveNode(r, children)];
    return node;
  }
  if (type === kRaw) return node[1];
  return node.map((elem) => resolveNode(r, elem));
}

export type ResolvedNode =
  | ResolvedNode[] // Concat
  | ResolvedElement // Render
  | string; // Raw HTML
export type ResolvedElement = [
  tag: typeof kElement,
  type: string,
  attrs: Record<string, unknown>,
  children: ResolvedNode,
];
/**
 * async rendering is done by creating an array of one item, which is already a
 * valid {@linkcode Node}, but the element is written once the data is
 * available. {@linkcode State} contains a count of how many async jobs are
 * left.
 */
export type InsertionPoint = [null | ResolvedNode];

/**
 * convert {@linkcode ResolvedNode} into HTML text. This operation happens
 * after all async work is settled. markup is emitted as concisely as possible.
 */
export function stringifyNode(node: ResolvedNode): string {
  ASSERT(node != null, "Unresolved Render Node");
  if (typeof node === "string") return node;
  const type = node[0];
  if (type === kElement) {
    return stringifyElement(node as ResolvedElement);
  }
  node = node as ResolvedNode[]; // TS cannot infer.
  let out = type ? stringifyNode(type) : "";
  const len = node.length;
  for (let i = 1; i < len; i++) {
    const elem = node[i];
    if (elem) out += stringifyNode(elem);
  }
  return out;
}

function stringifyElement(element: ResolvedElement) {
  const { 1: tag, 2: attrs, 3: children } = element;
  let out = "<" + tag;
  for (const prop in attrs) {
    const value = attrs[prop];
    if (!value || typeof value === "function") continue;
    let attr;
    switch (prop) {
      default:
        attr = `${prop}=${quoteIfNeeded(escapeAttribute(String(value)))}`;
        break;
      case "className": // Legacy React Compat
      case "class": {
        const str = clsx(value as ClassName);
        if (!str) continue;
        attr = `class=${quoteIfNeeded(escapeAttribute(str))}`;
        break;
      }
      case "style": {
        attr = typeof value === "string"
          ? `style=${quoteIfNeeded(escapeAttribute(value))}`
          : stringifyStyleAttribute(value as Record<string, string>);
        break;
      }
      case "htmlFor":
        throw new Error("Do not use the `htmlFor` attribute. Use `for`");
      case "dangerouslySetInnerHTML":
        throw new Error(
          "Do not use the `dangerouslySetInnerHTML` attribute. Use `render.raw()`",
        );
      // Do not process these
      case "children":
      case "ref":
      case "key":
        continue;
    }
    if (!out.endsWith('"')) out += " ";
    out += attr;
  }
  out = out.trimEnd() + ">";
  if (children) out += stringifyNode(children);
  if (
    tag !== "br" &&
    tag !== "img" &&
    tag !== "input" &&
    tag !== "meta" &&
    tag !== "link" &&
    tag !== "hr"
  ) {
    out += `</${tag}>`;
  }
  return out;
}

function stringifyStyleAttribute(style: Record<string, string>): string {
  let out = ``;
  for (const styleName in style) {
    if (out) out += ";";
    out += `${styleName.replace(/[A-Z]/g, "-$&").toLowerCase()}:${
      escapeAttribute(
        String(style[styleName]),
      )
    }`;
  }
  if (!out) return "";
  return "style=" + quoteIfNeeded(out);
}

export function quoteIfNeeded(text: string): string {
  if (text.match(/["/> ]/)) return '"' + text + '"';
  return text;
}

// -- utility functions --

/** Construct {@link State} */
export function init(
  allowAsync: boolean,
  context: ContextValue[] | Map<Context, object>,
): State {
  return {
    async: allowAsync ? 0 : -1,
    rejections: null,
    asyncDone: null,
    context: Array.isArray(context)
      ? new Map(context.map((value) => [value[kContext], value]))
      : context,
  };
}

export type ClassName = string | Record<string, boolean | null> | ClassName[];
export function clsx(mix: ClassName): string {
  let k, y, str = "";
  if (typeof mix === "string") {
    return mix;
  } else if (typeof mix === "object") {
    if (Array.isArray(mix)) {
      for (k = 0; k < mix.length; k++) {
        if (mix[k] && (y = clsx(mix[k]))) {
          str && (str += " ");
          str += y;
        }
      }
    } else {
      for (k in mix) {
        if (mix[k]) {
          str && (str += " ");
          str += k;
        }
      }
    }
  }
  return str;
}

// TODO: combine into one function which decides if an attribute needs quotes
// and escapes it correctly depending on the context.

/** @deprecated */
export const escapeHtmlContent = (unsafeText: string): string =>
  String(unsafeText)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
/** @deprecated */
const escapeAttribute = (unsafeText: string): string =>
  String(unsafeText)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
/** @deprecated */
export const escapeHtml = (unsafeText: string): string =>
  String(unsafeText)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;")
    .replace(/`/g, "&#x60;");

/** @deprecated */
export function inspect(object: unknown): string {
  try {
    return require("node:util").inspect(object);
  } catch {
    return typeof object;
  }
}

/** descriminator for {@linkcode Element} */
const kElement = Symbol("Element");
/** descriminator for {@linkcode Raw} */
const kRaw = Symbol("Raw");
/** secret key to facilitate {@linkcode init} with a `ContextValue[]` */
const kContext: unique symbol = Symbol();

import { ASSERT, UNWRAP } from "lib/assert.ts";
