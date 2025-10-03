/**
 * ANSI escape sequences can be used to style text in a tty or perform other
 * interactions. This file contains many constants for escape codes, as well as
 * functions for ones that take an argument, such as `cursorUp`.
 *
 * Note that this file only produces escape sequences, and does not yet feature
 * detection or fallback code.
 *
 * @module
 */

/** resets all ansi styles */
export const reset: string = `\x1b[0m`;

/**
 * puts the text in bold. can be combined with `dim` and colors.
 * reset with `resetWeight`.
 */
export const bold: string = `\x1b[1m`;
/**
 * puts the text a more faded color, dimming it. can be combined with `bold` to
 * produce bold-dim text. dim can be combined with any color to make a dimmed
 * version of that color. reset with `resetWeight`.
 */
export const dim: string = `\x1b[2m`;
/** resets `bold` and `dim` */
export const resetWeight: string = `\x1b[22m`;

/** resets foreground color */
export const fgReset: string = `\x1b[39m`;
/** sets the foreground color to black. on light mode terminals, this color may
 * be visible. */
export const fgBlack: string = `\x1b[30m`;
/** sets the foreground color to red */
export const fgRed: string = `\x1b[31m`;
/** sets the foreground color to green */
export const fgGreen: string = `\x1b[32m`;
/** sets the foreground color to yellow */
export const fgYellow: string = `\x1b[33m`;
/** sets the foreground color to blue */
export const fgBlue: string = `\x1b[34m`;
/** sets the foreground color to magenta */
export const fgMagenta: string = `\x1b[35m`;
/** sets the foreground color to cyan */
export const fgCyan: string = `\x1b[36m`;
/**
 * sets the foreground color to (dark) white / grey / gray. this color is
 * brighter than `fgBrightBlack`. consider `dim` for greyed out text and
 * `fgReset` to set the default foreground color.
 */
export const fgWhite: string = `\x1b[37m`;
/**
 * sets the foreground color to bright black / grey / gray. consider `dim` for
 * greyed out text.
 */
export const fgBrightBlack: string = `\x1b[90m`;
/** sets the foreground color to bright red */
export const fgBrightRed: string = `\x1b[91m`;
/** sets the foreground color to bright green */
export const fgBrightGreen: string = `\x1b[92m`;
/** sets the foreground color to bright yellow */
export const fgBrightYellow: string = `\x1b[93m`;
/** sets the foreground color to bright blue */
export const fgBrightBlue: string = `\x1b[94m`;
/** sets the foreground color to bright magenta */
export const fgBrightMagenta: string = `\x1b[95m`;
/** sets the foreground color to bright cyan */
export const fgBrightCyan: string = `\x1b[96m`;
/**
 * sets the foreground color to bright white.  consider `dim` for greyed out
 * text and `fgReset` to set the default foreground color.
 */
export const fgBrightWhite: string = `\x1b[97m`;
/** sets the foreground color to a color in the 256 color palette. */
export function fg256(n: number): string {
  return `\x1b[38;5;${n}m`;
}
/** sets the foreground color to an rgb color. */
export function fgRgb(r: number, g: number, b: number): string {
  return `\x1b[38;2;${r};${g};${b}m`;
}

/** resets the cell background color. */
export const bgReset: string = `\x1b[49m`;
/** sets the cell background to black. consider `bgReset` to clear the background. */
export const bgBlack: string = `\x1b[40m`;
/** sets the cell background to red. */
export const bgRed: string = `\x1b[41m`;
/** sets the cell background to green. */
export const bgGreen: string = `\x1b[42m`;
/** sets the cell background to yellow. */
export const bgYellow: string = `\x1b[43m`;
/** sets the cell background to blue. */
export const bgBlue: string = `\x1b[44m`;
/** sets the cell background to magenta. */
export const bgMagenta: string = `\x1b[45m`;
/** sets the cell background to cyan. */
export const bgCyan: string = `\x1b[46m`;
/**
 * sets the cell background to (dark) white / grey / gray. this color is
 * brighter than `bgBrightBlack`.
 */
export const bgWhite: string = `\x1b[47m`;
/**
 * sets the cell background to bright black. consider `bgReset` to clear the
 * background.
 */
export const bgBrightBlack: string = `\x1b[100m`;
/** sets the cell background to bright red. */
export const bgBrightRed: string = `\x1b[101m`;
/** sets the cell background to bright green. */
export const bgBrightGreen: string = `\x1b[102m`;
/** sets the cell background to bright yellow. */
export const bgBrightYellow: string = `\x1b[103m`;
/** sets the cell background to bright blue. */
export const bgBrightBlue: string = `\x1b[104m`;
/** sets the cell background to bright magenta. */
export const bgBrightMagenta: string = `\x1b[105m`;
/** sets the cell background to bright cyan. */
export const bgBrightCyan: string = `\x1b[106m`;
/** sets the cell background to bright white. */
export const bgBrightWhite: string = `\x1b[107m`;
/** sets the background color to a color in the 256 color palette. */
export function bg256(n: number): string {
  return `\x1b[48;5;${n}m`;
}
/** sets the background color to an rgb color. */
export function bgRgb(r: number, g: number, b: number): string {
  return `\x1b[48;2;${r};${g};${b}m`;
}

// cursor management

/** move the cursor up `n` units. */
export function cursorUp(n: number): string {
  return n ? `\x1b[${n}A` : "";
}
/** move the cursor to the start of it's current line. */
export const startOfLine: string = "\r";
/** move the cursor to the start of the next line. */
export const startOfNextLine: string = "\n";

// erasure
/** clear from and including the current cell right to the end of the line. */
export const clearToEndOfLine: string = "\x1b[K";
/** clear from and including the current cell left to the start of the line. */
export const clearToStartOfLine: string = "\x1b[1K";
/** clear the entire line that the cursor is on without moving it. */
export const clearFullLine: string = "\x1b[2K";

/**
 * Begin Synchronized Output
 * https://gist.github.com/christianparpart/d8a62cc1ab659194337d73e399004036
 */
export const syncStart: string = "\x1b[?2026h";
/** End Synchronized Output */
export const syncEnd: string = "\x1b[?2026l";

/**
 * Apply ANSI styles to text. `code` is a concatenation of zero or more styles,
 * which will be cleared as required.
 */
export function style(code: string, text: string): string {
  code = mergeStyles(code);
  if (!code) return text;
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

/**
 * Convert a string with ansi text into a string where all the codes have been
 * turned into their original names.
 */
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

/** Measure the visible length of a string, ignoring ansi codes. */
export function widthInTerminal(str: string): number {
  let width = 0;
  if (str.includes("\x1b")) str = str.replace(ansiEscapes, "");
  for (let i = 0, { length } = str; i < length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 32) continue;
    if (code < 127) {
      width += 1;
      continue;
    }
    for (const { segment } of segmenter.segment(str.slice(i))) {
      if (segment.length === 1) {
        if (code < 32) continue;
        if (code < 127) {
          width += 1;
          continue;
        }
      }
      width += segmentWidth(segment);
    }
    return width;
  }
  return width;
}

/**
 * Like `str.slice(0, columns)`, but respecting width in a terminal.
 * preserves ansi escape sequences.
 */
// TODO: rename to trimForTerminal
export function trimToWidth(str: string, columns: number): string {
  let width = 0;
  let ansi = false;
  for (let i = 0, { length } = str; i < length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 32) {
      if (code === 0x1b) {
        const esc = str.slice().match(ansiEscapes);
        if (esc) i += esc[0].length - 1, ansi = true;
      }
      continue;
    }
    if (code < 127) {
      width += 1;
      if (width >= columns) {
        const result = str.slice(0, i + 1);
        return ansi ? result + "\x1b[0m" : result;
      }
      continue;
    }
    // non-ascii path
    let out = str.slice(0, i);
    str = str.slice(i);
    const segments = segmenter.segment(str);
    {
      const { segment } = UNWRAP(segments.containing(0));
      width += segmentWidth(segment);
      if (width > columns) return ansi ? out + "\x1b[0m" : out;
      out += segment;
      i = segment.length;
    }
    for ({ length } = str; i < length; i += 1) {
      const code = str.charCodeAt(i);
      if (code === 0x1b) {
        const esc = str.slice(i).match(ansiEscapes);
        if (esc) {
          i += esc[0].length - 1, ansi = true;
          out += esc[0];
          continue;
        }
      }
      const { segment } = UNWRAP(segments.containing(i));
      width += segmentWidth(segment);
      if (width > columns) return ansi ? out + "\x1b[0m" : out;
      out += segment;
    }
    return out;
  }
  return str;
}

// derived from sindresorhus's wonderful `string-width`
// https://github.com/sindresorhus/string-width/blob/42e7b697393a9b9ff732f9bd3ab1db87c3c208b2/index.js
// https://github.com/sindresorhus/get-east-asian-width/blob/6aee3824b5e2ade910a38ed93cf9d89b7b5a8e5b/index.js
// MIT license
const segmenter = /* @__PURE__ */ new Intl.Segmenter();
const ansiEscapes =
  /[\u001B\u009B][[\]()#;?]*(?:(?:(?:(?:;[-a-zA-Z\d\/\#&.:=?%@~_]+)*|[a-zA-Z\d]+(?:;[-a-zA-Z\d\/\#&.:=?%@~_]*)*)?(?:\u0007|\u001B\u005C|\u009C))|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g;
const zeroWidthClusterRegex =
  /^(?:\p{Default_Ignorable_Code_Point}|\p{Control}|\p{Mark}|\p{Surrogate})+$/v;
const leadingNonPrintingRegex =
  /^[\p{Default_Ignorable_Code_Point}\p{Control}\p{Format}\p{Mark}\p{Surrogate}]+/v;
const rgiEmojiRegex = /^\p{RGI_Emoji}$/v;
function segmentWidth(segment: string) {
  if (zeroWidthClusterRegex.test(segment)) return 0;
  if (rgiEmojiRegex.test(segment)) return 2;

  // deno-fmt-ignore
  const list = [
      0x3000, 0x231A, 0x231B, 0x2329, 0x232A, 0x23F0, 0x23F3, 0x25FD, 0x25FE,  0x2614,  0x2615,
      0x267F, 0x2693, 0x26A1, 0x26AA, 0x26AB, 0x26BD, 0x26BE, 0x26C4, 0x26C5,  0x26CE,  0x26D4,
      0x26EA, 0x26F2, 0x26F3, 0x26F5, 0x26FA, 0x26FD, 0x2705, 0x270A, 0x270B,  0x2728,  0x274C,
      0x274E, 0x2757, 0x27B0, 0x27BF, 0x2B1B, 0x2B1C, 0x2B50, 0x2B55, 0x1AFFD, 0x1AFFE, 0x1B132,
      0x1B155, 0x1F004, 0x1F0CF, 0x1F18E, 0x1F250, 0x1F251, 0x1F3F4,  0x1F440, 0x1F57A, 0x1F595,
      0x1F596, 0x1F5A4, 0x1F6CC, 0x1F6EB, 0x1F6EC, 0x1F7F0, 0x1FAC8,
    ];
  const x = segment.replace(leadingNonPrintingRegex, "").codePointAt(0) ?? 0;
  return 1 + +(
    // full
    x >= 0xFF01 && x <= 0xFF60 || x >= 0xFFE0 && x <= 0xFFE6 ||
    // wide
    x >= 0x1100 && x <= 0x115F || x >= 0x23E9 && x <= 0x23EC ||
    x >= 0x2630 && x <= 0x2637 || x >= 0x2648 && x <= 0x2653 ||
    x >= 0x268A && x <= 0x268F || x >= 0x2753 && x <= 0x2755 ||
    x >= 0x2795 && x <= 0x2797 || x >= 0x2E80 && x <= 0x2E99 ||
    x >= 0x2E9B && x <= 0x2EF3 || x >= 0x2F00 && x <= 0x2FD5 ||
    x >= 0x2FF0 && x <= 0x2FFF || x >= 0x3001 && x <= 0x303E ||
    x >= 0x3041 && x <= 0x3096 || x >= 0x3099 && x <= 0x30FF ||
    x >= 0x3105 && x <= 0x312F || x >= 0x3131 && x <= 0x318E ||
    x >= 0x3190 && x <= 0x31E5 || x >= 0x31EF && x <= 0x321E ||
    x >= 0x3220 && x <= 0x3247 || x >= 0x3250 && x <= 0xA48C ||
    x >= 0xA490 && x <= 0xA4C6 || x >= 0xA960 && x <= 0xA97C ||
    x >= 0xAC00 && x <= 0xD7A3 || x >= 0xF900 && x <= 0xFAFF ||
    x >= 0xFE10 && x <= 0xFE19 || x >= 0xFE30 && x <= 0xFE52 ||
    x >= 0xFE54 && x <= 0xFE66 || x >= 0xFE68 && x <= 0xFE6B ||
    x >= 0x16FE0 && x <= 0x16FE4 || x >= 0x16FF0 && x <= 0x16FF6 ||
    x >= 0x17000 && x <= 0x18CD5 || x >= 0x18CFF && x <= 0x18D1E ||
    x >= 0x18D80 && x <= 0x18DF2 || x >= 0x1AFF0 && x <= 0x1AFF3 ||
    x >= 0x1AFF5 && x <= 0x1AFFB || x >= 0x1B150 && x <= 0x1B152 ||
    x >= 0x1B164 && x <= 0x1B167 || x >= 0x1B170 && x <= 0x1B2FB ||
    x >= 0x1D300 && x <= 0x1D356 || x >= 0x1D360 && x <= 0x1D376 ||
    x >= 0x1F191 && x <= 0x1F19A || x >= 0x1F200 && x <= 0x1F202 ||
    x >= 0x1F210 && x <= 0x1F23B || x >= 0x1F240 && x <= 0x1F248 ||
    x >= 0x1F260 && x <= 0x1F265 || x >= 0x1F300 && x <= 0x1F320 ||
    x >= 0x1F32D && x <= 0x1F335 || x >= 0x1F337 && x <= 0x1F37C ||
    x >= 0x1F37E && x <= 0x1F393 || x >= 0x1F3A0 && x <= 0x1F3CA ||
    x >= 0x1F3CF && x <= 0x1F3D3 || x >= 0x1F3E0 && x <= 0x1F3F0 ||
    x >= 0x1F3F8 && x <= 0x1F43E || x >= 0x1F442 && x <= 0x1F4FC ||
    x >= 0x1F4FF && x <= 0x1F53D || x >= 0x1F54B && x <= 0x1F54E ||
    x >= 0x1F550 && x <= 0x1F567 || x >= 0x1F5FB && x <= 0x1F64F ||
    x >= 0x1F680 && x <= 0x1F6C5 || x >= 0x1F6D0 && x <= 0x1F6D2 ||
    x >= 0x1F6D5 && x <= 0x1F6D8 || x >= 0x1F6DC && x <= 0x1F6DF ||
    x >= 0x1F6F4 && x <= 0x1F6FC || x >= 0x1F7E0 && x <= 0x1F7EB ||
    x >= 0x1F90C && x <= 0x1F93A || x >= 0x1F93C && x <= 0x1F945 ||
    x >= 0x1F947 && x <= 0x1F9FF || x >= 0x1FA70 && x <= 0x1FA7C ||
    x >= 0x1FA80 && x <= 0x1FA8A || x >= 0x1FA8E && x <= 0x1FAC6 ||
    x >= 0x1FACD && x <= 0x1FADC || x >= 0x1FADF && x <= 0x1FAEA ||
    x >= 0x1FAEF && x <= 0x1FAF8 || x >= 0x20000 && x <= 0x2FFFD ||
    x >= 0x30000 && x <= 0x3FFFD || x >= 0x1B000 && x <= 0x1B122 ||
    list.includes(x)
  );
}

import * as self from "lib/string/ansi.ts";
import { UNWRAP } from "lib/assert.ts";
