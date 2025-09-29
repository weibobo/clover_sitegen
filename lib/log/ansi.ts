export const reset: string = `\x1b[0m`;

export const bold: string = `\x1b[1m`;
export const dim: string = `\x1b[2m`;
export const resetWeight: string = `\x1b[22m`;

export const fgReset: string = `\x1b[39m`;
export const fgBlack: string = `\x1b[30m`;
export const fgRed: string = `\x1b[31m`;
export const fgGreen: string = `\x1b[32m`;
export const fgYellow: string = `\x1b[33m`;
export const fgBlue: string = `\x1b[34m`;
export const fgMagenta: string = `\x1b[35m`;
export const fgCyan: string = `\x1b[36m`;
export const fgWhite: string = `\x1b[37m`;
export const fgBrightBlack: string = `\x1b[90m`;
export const fgBrightRed: string = `\x1b[91m`;
export const fgBrightGreen: string = `\x1b[92m`;
export const fgBrightYellow: string = `\x1b[93m`;
export const fgBrightBlue: string = `\x1b[94m`;
export const fgBrightMagenta: string = `\x1b[95m`;
export const fgBrightCyan: string = `\x1b[96m`;
export const fgBrightWhite: string = `\x1b[97m`;
export function fg256(n: number): string {
  return `\x1b[38;5;${n}m`;
}
export function fgRgb(r: number, g: number, b: number): string {
  return `\x1b[38;2;${r};${g};${b}m`;
}

export const bgReset: string = `\x1b[49m`;
export const bgBlack: string = `\x1b[40m`;
export const bgRed: string = `\x1b[41m`;
export const bgGreen: string = `\x1b[42m`;
export const bgYellow: string = `\x1b[43m`;
export const bgBlue: string = `\x1b[44m`;
export const bgMagenta: string = `\x1b[45m`;
export const bgCyan: string = `\x1b[46m`;
export const bgWhite: string = `\x1b[47m`;
export const bgBrightBlack: string = `\x1b[100m`;
export const bgBrightRed: string = `\x1b[101m`;
export const bgBrightGreen: string = `\x1b[102m`;
export const bgBrightYellow: string = `\x1b[103m`;
export const bgBrightBlue: string = `\x1b[104m`;
export const bgBrightMagenta: string = `\x1b[105m`;
export const bgBrightCyan: string = `\x1b[106m`;
export const bgBrightWhite: string = `\x1b[107m`;
export function bg256(n: number): string {
  return `\x1b[48;5;${n}m`;
}
export function bgRgb(r: number, g: number, b: number): string {
  return `\x1b[48;2;${r};${g};${b}m`;
}

// cursor management
export function cursorUp(n: number): string {
  return n ? `\x1b[${n}A` : "";
}
export const startOfLine: string = "\r";
export const startOfNextLine: string = "\n";

// erasure
export const clearToEndOfLine: string = "\x1b[K";
export const clearToStartOfLine: string = "\x1b[1K";
export const clearFullLine: string = "\x1b[2K";

// Synchronized Output
// https://gist.github.com/christianparpart/d8a62cc1ab659194337d73e399004036
export const syncStart: string = "\x1b[?2026h";
export const syncEnd: string = "\x1b[?2026l";

export function style(code: string, text: string): string {
  code = mergeStyles(code);
  const fg = /[\[;][39]/.test(code);
  const bg = /[\[;](?:4|10)/.test(code);
  const bold = /[\[;](?:1)[;m]/.test(code);
  const dim = /[\[;](?:2)[;m]/.test(code);
  return code + text +
    mergeStyles(
      (fg ? fgReset : "") +
        (bg ? bgReset : "") +
        (bold ? resetWeight : "") +
        (dim ? resetWeight : ""),
    );
}

/**
 * Given a string of multiple style ansi codes, combines all of them.
 * Must be used on a string of only ansi style codes.
 */
export function mergeStyles(code: string): string {
  let styles = [];
  while (code.length) {
    if (!code.startsWith("\x1b[")) {
      throw new Error("invalid style string: " + JSON.stringify(code));
    }
    const end = code.indexOf("m");
    if (end === -1) {
      throw new Error("invalid style string: " + JSON.stringify(code));
    }
    styles.push(code.slice(2, end));
    code = code.slice(end + 1);
  }
  return `\x1b[${styles.join(";")}m`;
}

export function debugAnsi(text: string): string {
  // deno-fmt-ignore
  const verbaitim: (keyof typeof self)[] = [
    "bgReset", "bgBlack", "bgRed", "bgGreen", "bgYellow", "bgBlue", "bgMagenta",
    "bgCyan", "bgWhite", "bgBrightBlack", "bgBrightRed", "bgBrightGreen",
    "bgBrightYellow", "bgBrightBlue", "bgBrightMagenta", "bgBrightCyan",
    "bgBrightWhite", "fgReset", "fgBlack", "fgRed", "fgGreen", "fgYellow",
    "fgBlue", "fgMagenta", "fgCyan", "fgWhite", "fgBrightBlack", "fgBrightRed",
    "fgBrightGreen", "fgBrightYellow", "fgBrightBlue", "fgBrightMagenta",
    "fgBrightCyan", "fgBrightWhite", "clearToEndOfLine", "clearToStartOfLine",
    "clearFullLine", "syncStart", "syncEnd", "bold", "dim", "resetWeight"
  ];
  for (const key of verbaitim) {
    text = text.replaceAll(
      String(self[key]),
      style(key.includes("cursor") ? fgBlue : fgCyan, `\${${key}}`),
    );
  }
  text = text.replace(/\x1b\[(\d+)A/g, style(fgYellow, "$${cursorUp($1)}"));
  text = text.replace(/\n/g, style(fgRed, "\\n"));
  text = text.replace(/\r/g, style(fgMagenta, "\\r"));
  return text;
}

import * as self from "lib/log/ansi.ts";
