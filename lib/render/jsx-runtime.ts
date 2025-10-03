/** @module
 * provides JSX integration with `lib/render.ts`.
 *
 * because the jsr does not allow default global augmentations, type
 * installation must be done manually by pasting this in your project:
 *
 *    declare global {
 *      namespace JSX {
 *        export type IntrinsicElements = jsx.IntrinsicElements;
 *        export type ElementChildrenAttribute = jsx.ElementChildrenAttribute;
 *        export type Element = jsx.Element;
 *        export type ElementType = jsx.ElementType;
 *        export type ElementClass = jsx.ElementClass;
 *      }
 *    }
 *    import * as jsx from "@clo/lib/render/jsx-runtime.ts";
 */

/** this element returns just its contents, and is used by `<>` fragment syntax. */
export function Fragment(
  { children }: { children: render.Node[] },
): render.Node[] {
  return children;
}

/** construct a JSX element in production mode. */
export function jsx(
  type: string | render.Component,
  attrs: Record<string, unknown>,
): render.Element {
  if (typeof type !== "function" && typeof type !== "string") {
    throw new Error("Invalid component type: " + render.inspect(type));
  }
  return render.element(type, attrs);
}

/** construct a JSX element in development mode. */
export function jsxDEV(
  type: string | render.Component,
  attrs: Record<string, unknown>,
  // Unused with the clover engine
  _key: string,
  // Unused with the clover engine
  _isStaticChildren: boolean,
  source: render.SrcLoc,
): render.Element {
  ASSERT(
    source != null,
    `Build tool does not emit correct JSX debugging information.`,
  );
  const { fileName, lineNumber, columnNumber } = source;

  // Assert the component type is valid to render.
  if (typeof type !== "function" && typeof type !== "string") {
    throw new Error(
      `Invalid component type at ${fileName}:${lineNumber}:${columnNumber}: ` +
        render.inspect(type) +
        ". Clover SSR element must be a function or string.",
    );
  }

  return render.element(type, attrs, source);
}

// Clover SSR engine does not yet distinguish between static and non-static JSX.
export { jsx as jsxs };

export interface IntrinsicElements {
  [name: string]: Record<string, unknown>;
}
export interface ElementChildrenAttribute {
  children: render.Node;
}
export type Element = render.Element;
export type ElementType = keyof IntrinsicElements | render.Component;
export type ElementClass = ReturnType<render.Component>;

import * as render from "lib/render.ts";
import { ASSERT } from "lib/assert.ts";
