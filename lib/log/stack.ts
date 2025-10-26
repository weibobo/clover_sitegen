/**
 * the default stack trace formatters in node.js, deno, and bun are all
 * extremely low quality. they don't highlight the most important information
 * and spend too much space on showing source code. this module provides tools
 * to {@linkcode parse} and {@linkcode format} errors. see {@linkcode format}'s
 * comment for design decisions.
 *
 * to get a taste of the formatter:
 * ```ts
 * try {
 *   processFile(undefined);
 * } catch (err) {
 *   console.error(stack.parse(err));
 *   console.error(stack.format(err, true));
 * }
 *
 * function processFile(file) {
 *   return fs.createReadStream(file);
 * }
 *
 * import * as fs from "node:fs";
 * import * as stack from "lib/log/stack.ts";
 * ```
 *
 * @module
 */

/** retrieved from `parse` */
export interface Frame {
  /** `null` if top-level code or unnamed function. */
  fn: string | null;
  /** `null` if from a built in without a module name. */
  file: string | null;
  /** `null` if the source provider doesn't have a source location. */
  line: number | null;
  /** almost certainly defined if `line` is, but the runtime may omit it */
  col: number | null;
}

/**
 * parse a error stack trace from either v8 (node, deno, chrome),
 * jsc (safari, bun), or spidermonkey (firefox).
 *
 * this function is derived from clover's work on bun's DevServer, which she
 * derived from stacktracejs. this file is more refined than those two:
 * https://github.com/oven-sh/bun/blob/b5f31a6ee2f52ea67eabeb61f6e6e71215d55b26/src/bake/client/stack-trace.ts
 * https://github.com/stacktracejs/error-stack-parser/blob/9f33c224b5d7b607755eb277f9d51fcdb7287e24/error-stack-parser.js
 *
 * supports parsing v8, JavaScriptCore, SpiderMonkey, and IE error stack
 * frames, effectively working in every JavaScript environment. leaves
 * filesystem urls and paths intact (won't convert 'file:///' to or from a file
 * path)
 */
export function parse(error: Error | string): Frame[] | null {
  const stack = (error as Error)?.stack ?? error;
  if (typeof stack !== "string") return null;
  return stack.match(regexV8Stack)
    ? parseV8OrIe(stack)
    : parseJscOrSpidermonkey(stack);
}

/**
 * capture and store for later, or use to trace the caller. with the
 * default `trimStart` of `2`, the caller file is `capture()[0]?.file`.
 */
export function capture(trimStart = 2): Frame[] {
  return parse(new Error())?.slice(trimStart) ?? [];
}

/**
 * convert an error into a human readable and debuggable string.
 *
 * this printer puts the error metadata at the top. each stack frame gets two
 * lines: the absolute path or url, and then one line of source code. having
 * five lines of context on just the top frame is useless, since five lines is
 * often not enough context to understand the entire block of code. one line is
 * all you need to remind yourself what the code on that line was doing. and if
 * you can see every frame's source code, you can much more easily figure out
 * what the bug is before opening the editor.
 *
 * to make understanding runtime code easier, `node:*` and `ext:deno` paths are
 * resolved into GitHub source code URLs, and node builtins will also display
 * their source code inline (via `node:fs` and `process.binding("natives")`).
 *
 * with zero external imports, it is safely included as a default error
 * formatter. it is used not only in `lib/log.ts`, but also in the headless
 * logger.
 */
export function format(error: Error, colors = false): string {
  const { name, message, stack: _, ...payload } = error;

  let out = (colors ? ansi.fgRed : "") +
    (name && name !== "Error" ? `[${name}] ` : "") +
    message + (colors ? ansi.fgReset : "") + "\n";

  out += Object.entries(payload)
    .map(([k, v]) =>
      "  " + k +
      (colors ? ansi.style(ansi.dim, ":") : ":") +
      " " + JSON.stringify(v) + "\n"
    )
    .join("");

  let frameLines = "[failed to parse stack trace string]";
  let frames = parse(error) ?? [];
  if ("Bun" in globalThis) {
    frames = frames.filter((frame) =>
      frame.file !== "native" || ![
        "moduleEvaluation",
        "loadAndEvaluateModule",
        "processTicksAndRejections",
      ].includes(frame.fn ?? "")
    );
  }
  if (error instanceof AggregateError) {
    for (const err of error.errors) {
      out += format(err, true);
    }
  }
  if (frames.length) {
    out += frames.map((frame) => formatFrame(frame, colors)).join("\n");
  }

  return out + "\n";
}

/** format a single stack trace frame. see `format` for more details. */
export function formatFrame(frame: Frame, colors: boolean): string {
  let { fn, file, line, col } = frame;
  let out = "";
  if (file === "native") file = null;
  const internal = !file || file.startsWith("node:") ||
    file.startsWith("bun:") ||
    file.startsWith("internal:") ||
    file.startsWith("ext:");

  if (file) {
    if (file.startsWith("file://")) file = new URL(file).pathname;
    const root = getPackageRoot(file);

    // filename
    if (
      internal &&
      // all bun internals do not line map
      ("Bun" in globalThis ||
        // deno transpiled internals do not line map
        ("Deno" in globalThis && root && root[2].endsWith(".ts")))
    ) {
      line = 0;
    }

    if (colors) {
      if (root) {
        const [pathTo, project] = root;
        out += ansi.dim + pathTo +
          ansi.mergeStyles(ansi.resetWeight + ansi.fgCyan) +
          project + ansi.fgReset;
      } else if (internal) {
        out += ansi.dim;
      }
      out += root?.[2] ?? file;
    } else out += root ? root.join("") : file;

    // location
    if (line) {
      if (colors) out += ansi.mergeStyles(ansi.dim + ansi.fgYellow);
      if (root?.[0]?.match(/^https:\/\/github.com/)) {
        out += "#L" + line;
      } else {
        out += ":";
        out += line;
        if (line) {
          out += ":";
          out += col;
        }
      }
      if (colors) {
        out += fn
          ? ansi.fgReset
          : ansi.mergeStyles(ansi.fgReset + ansi.resetWeight);
      }
    } else if (fn) {
      out += ansi.dim;
    }
  } else {
    if (colors) out += ansi.dim;
    out += "[unknown source]";
    if (colors && !fn) out += ansi.resetWeight;
  }

  if (fn) {
    if (internal) {
      out += " at " + fn + ansi.resetWeight;
    } else {
      out += " at " +
        ansi.mergeStyles(ansi.resetWeight + ansi.fgCyan) +
        fn + ansi.fgReset;
    }
  }

  preview: {
    if (!file || !line) break preview;
    const code = getSourceCode(file);
    if (!code) break preview;
    const text = code[line - 1];
    if (!text) break preview;
    out += "\n";
    if (colors) {
      if (col) {
        // get a selection where the error happened
        let l = col - 1;
        let r = col;
        while (l > 0 && !/[a-zA-Z0-9_$\s]/.test(text[l]!)) l -= 1;
        while (l > 1 && /[a-zA-Z0-9_$]/.test(text[l - 1]!)) l -= 1;
        while (r < text.length && /[a-zA-Z0-9_$]/.test(text[r]!)) r += 1;
        // expand to special cases
        let center = text.slice(l, r);
        if (center === "new") {
          r += text.slice(r).match(/\s*[a-zA-Z0-9_$]+/)?.[0]?.length ?? 0;
        }
        // print it all red, but use dim and bold to highlight the problem
        const left = text.slice(0, l);
        center = text.slice(l, r);
        const right = text.slice(r);
        const irrelevant = internal || file?.includes("node_modules");
        const fg = !irrelevant ? ansi.fgRed : "";
        const bold = !irrelevant ? ansi.bold : ansi.dim + ansi.bold;
        out += (left
          ? ansi.mergeStyles(fg + ansi.dim) + left +
            ansi.mergeStyles(ansi.resetWeight + bold)
          : ansi.mergeStyles(fg + bold)) +
          center + (right
            ? ansi.mergeStyles(ansi.resetWeight + ansi.dim) +
              right
            : "") +
          ansi.mergeStyles(ansi.resetWeight + ansi.fgReset);
      } else {
        out += text;
      }
    } else {
      out += text;
    }
  }

  return out;
}

const existCache = new Map<string, boolean>();
function getPackageRoot(absPath: string) {
  const fs = node.builtin("fs");
  const path = node.builtin("path");
  const process = globalThis.process;
  if (!fs || !path || !process) return null;

  const isNodeBuiltin = absPath.startsWith("node:");
  if (
    "Bun" in globalThis &&
    (isNodeBuiltin || absPath.startsWith("internal:"))
  ) {
    return [
      `https://github.com/oven-sh/bun/blob/bun-v${process.versions.bun}/src/js/`,
      "",
      absPath.replace(":", "/") + ".ts",
    ];
  }
  if (isNodeBuiltin) {
    if ("Deno" in globalThis) {
      return [
        `https://github.com/denoland/deno/blob/v${process.versions.deno}/ext/node/polyfills/`,
        "",
        absPath.slice(5) + ".js",
      ];
    }
    return [
      `https://github.com/nodejs/node/blob/${process.version}/lib/`,
      "",
      absPath.slice(5) + ".js",
    ];
  }
  if (
    absPath.startsWith("ext:deno_") &&
    process.versions.deno &&
    // these files are transpiled without source maps.
    !absPath.endsWith(".ts.js")
  ) {
    const node = absPath.startsWith("ext:deno_node");
    const filename = node
      ? absPath.slice("ext:deno_node/".length)
      : absPath.slice("ext:deno_".length);
    return [
      `https://github.com/denoland/deno/blob/v${process.versions.deno}/ext/` +
      (node ? "node/polyfills/" : ""),
      "",
      node && filename.endsWith(".ts.js") ? filename.slice(0, -3) : filename,
    ];
  }

  if (!path.isAbsolute(absPath)) return null;
  let dir = path.dirname(absPath);
  do {
    let exists = existCache.get(dir);
    if (exists == null) {
      existCache.set(
        dir,
        exists = fs.existsSync(path.join(dir, "package.json")) ||
          fs.existsSync(path.join(dir, "deno.json")),
      );
    }
    if (exists) {
      return [
        path.dirname(dir) + path.sep,
        path.basename(dir),
        absPath.slice(dir.length),
      ] as const;
    }
  } while (dir !== (dir = path.dirname(dir)));
  return "";
}

const codeCache = new Map<string, string[]>();
function getSourceCode(file: string) {
  const fs = node.builtin("fs");
  const path = node.builtin("path");
  if (!fs || !path) return null;
  if (file.startsWith("node:")) {
    // node.js has a secret binding for all the internal source codes
    return node.binding("natives")?.[file.slice(5)]?.split("\n") ?? null;
  } else {
    // bun and deno do not offer a way to get source code of internal modules,
    // probably for good reason.
    //
    // i originally had an idea to download and transpile the version to
    // provide a reference and source code, but it's undocumented how deno
    // compiles their code and i don't think bun's line numbers actually remap
    // correctly.
  }
  if (!path.isAbsolute(file)) return null;
  let cache = codeCache.get(file);
  if (cache == null) {
    try {
      codeCache.set(file, cache = fs.readFileSync(file, "utf-8").split("\n"));
    } catch {}
  }
  return cache;
}

function parseV8OrIe(stack: string): Frame[] {
  return stack
    .split("\n")
    .filter((line) => !!line.match(regexV8Stack))
    .map(function (line) {
      let sanitizedLine = line
        .replace(/^\s+/, "")
        .replace(/\(eval code/g, "(")
        .replace(/^.*?\s+/, "");

      // capture and preserve the parenthesized location "(/foo/my bar.js:12:87)" in
      // case it has spaces in it, as the string is split on \s+ later on
      const loc = sanitizedLine.match(/ (\(.+\)$)/);

      // remove the parenthesized location from the line, if it was matched
      sanitizedLine = loc ? sanitizedLine.replace(loc[0], "") : sanitizedLine;

      // if a location was matched, pass it to extractLocation() otherwise pass all sanitizedLine
      // because this line doesn't have function name
      const locationParts = extractLocation(loc?.[1] ?? sanitizedLine);
      const functionName = (loc && sanitizedLine) || undefined;
      const fileName = ["eval", "<anonymous>"].indexOf(locationParts[0]) > -1
        ? undefined
        : locationParts[0];

      return {
        fn: functionName ?? null,
        file: fileName,
        line: 0 | locationParts[1],
        col: 0 | locationParts[2],
      } satisfies Frame;
    });
}

function parseJscOrSpidermonkey(stack: string): Frame[] {
  // Using string literal "\n" does not work in Safari.
  return stack.split(/\n/g).map((source) => {
    let fn: string | null = "";
    let file: string | null = null;
    let line: number | null = null;
    let col: number | null = null;
    if (source.endsWith("@")) {
      // Safari eval frames only have function names and nothing else
      fn = source.slice(0, -1);
    } else if (source.indexOf("@") === -1 && source.indexOf(":") === -1) {
      // Safari eval frames only have function names and nothing else
      fn = source.endsWith("@") ? source.slice(0, -1) : source;
    } else {
      const matches = source.match(regexFunctionName);
      const functionName = matches && matches[1] ? matches[1] : undefined;
      const locationParts = extractLocation(
        source.replace(regexFunctionName, ""),
      );
      fn = functionName!;
      file = locationParts[0];
      line = 0 | locationParts[1];
      col = 0 | locationParts[2];
    }
    if (fn === "module code") fn = null;
    return {
      fn,
      file,
      line,
      col,
    };
  });
}

function extractLocation(urlLike: string) {
  // Fail-fast but return locations like "(native)"
  if (urlLike.indexOf(":") === -1) {
    return [urlLike];
  }

  const parts: any = regexLocation.exec(urlLike.replace(/[()]/g, ""));
  return [parts[1], parts[2] || undefined, parts[3] || undefined];
}

const regexFunctionName = /((.*".+"[^@]*)?[^@]*)(?:@)/;
const regexV8Stack = /^\s*at .*(\S+:\d+|\(native\))/m;
const regexLocation = /(.+?)(?::(\d+))?(?::(\d+))?$/;

import * as ansi from "lib/string/ansi.ts";
import * as node from "lib/node.ts";
