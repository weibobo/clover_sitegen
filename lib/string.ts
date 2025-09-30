/** Escape a value for use in a regular expression. */
export function escapeRegExp(unsafeText: string) {
  return unsafeText.replace(/[\$\\]/g, "\\$&");
}

// TODO: this function is not benchmarked
export function countNewlines(str: string): number {
  let count = 0;
  for (let i = 0, { length } = str; i < length; i += 1) {
    if (str[i] === "\n") count += 1;
  }
  return count;
}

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

export function escapeShellArgument(s: string): string {
  if (s.length === 0) return "''";
  if (/^[a-zA-Z0-9_\-.\/@,+=%:]+$/.test(s) && s[0] !== ":") return s;
  if (!s.includes("'")) return `'${s}'`;
  if (!/["$`\\]/.test(s)) return `"${s}"`;
  return `'${s.replace(/'/g, "'\\''")}'`;
}

import { UNWRAP } from "lib/assert.ts";
