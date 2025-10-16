export type ScriptId = string;

export interface PageExports extends ViewExports {
  regenerate?: PageRegenerateOptions;
}
export interface ViewExports {
  default: render.Component;
  meta: meta.Meta | ((props: { ssr: true }) => Promise<meta.Meta> | meta.Meta);
  theme?: css.Theme;
  layout?: Layout;
}
export interface Layout {
  default: render.Component;
  theme?: css.Theme;
  // TODO: nested layout
}
export interface PageRegenerateOptions {
  tags?: string[];
  seconds?: number;
  debounce?: number;
}

/**
 * A filesystem object associated with some ID,
 * such as a page's route to it's source file.
 */
export interface FileItem {
  id: string;
  file: string;
}
export interface Section {
  root: string;
  base?: string;
}
export interface Font {
  name: string;
  /**
   * Specify either font name, file path, or URL to fetch it.
   * Private fonts do not have a URL and will fail to build if missing.
   */
  sources: string[];
  subsets: Array<{
    vars?: Record<string, FontVariableAxis>;
    layoutFeatures?: string[];
    unicodes: FontRange | FontRange[];
    /** Include [ext] to autofill 'woff2' */
    asset: string;
  }>;
}
export type FontVars = Record<string, FontVariableAxis>;
export type FontVariableAxis = number | [min: number, max: number];
export type FontRange = string | number | { start: number; end: number };

export const context = new render.Context(() => ({
  scripts: new Set<string>(),
}));

/** Add a client-side script to the page. */
export function addScript(id: ScriptId | { value: ScriptId }) {
  context.get().scripts.add(typeof id === "string" ? id : id.value);
}

// TODO: self-host plausible for extra privacy. i am in a rush as i write this
// TODO: properly locate this constant in `site.ts`
//
// I have this so I can see if the blog is actually seen by people. And for
// understanding where paperclover.net gets its load for. When I need to scale
// large enough, analytics will determine the location of the second web
// hosting node.
export const analytics =
  `<script async src="https://plausible.io/js/pa-Ajv81BZMkpbEE4QFznyoS.js"></script>
<script>window.plausible=window.plausible||function(){(plausible.q=plausible.q||[]).push(arguments)},plausible.init=plausible.init||function(i){plausible.o=i||{}};plausible.init()</script> `;

export function wrapDocument({
  body,
  head,
  inlineCss,
  scripts,
}: {
  head: string;
  body: string;
  inlineCss: string;
  scripts: string;
}) {
  return `<!doctype html><html lang=en><head><meta charset=utf8>${head}${
    inlineCss ? `<style>${inlineCss}</style>` : ""
  }${analytics}</head><body>${body}${
    scripts ? `<script>${scripts}</script>` : ""
  }</body></html>`;
}

export function joinScripts(scriptSources: string[]) {
  const { length } = scriptSources;
  if (scriptSources[0] == null) return "";
  if (length === 1) return UNWRAP(scriptSources[0]);
  return "[" + scriptSources.map((source) => `()=>{${source}}`).join(",") +
    "].map(e=>e())";
}

import * as render from "lib/render.ts";
import type * as meta from "lib/render/meta.ts";
import type * as css from "../css.ts";
import { UNWRAP } from "lib/assert.ts";
