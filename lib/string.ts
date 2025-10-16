// TODO: this function is not benchmarked
export function countNewlines(str: string): number {
  let count = 0;
  for (let i = 0, { length } = str; i < length; i += 1) {
    if (str[i] === "\n") count += 1;
  }
  return count;
}

/** Escape a string for use in a regular expression. */
export function escapeRegExp(unsafeText: string): string {
  // TODO: in May 2025, RegExp.escape exists
  return unsafeText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Escape a string for use in a regular expression. */
export function escapeRegExpReplacement(unsafeText: string): string {
  return unsafeText.replace(/\$/g, "$$$$");
}

/**
 * Escape a string for use in a POSIX shell. Prefers easier to read output vs
 * simpler implementation.
 */
export function escapeShellArgument(s: string): string {
  if (s.length === 0) return "''";
  if (/^[a-zA-Z0-9_\-./@,+=%:]+$/.test(s) && s[0] !== ":") return s;
  if (!s.includes("'")) return `'${s}'`;
  if (!/["$`\\]/.test(s)) return `"${s}"`;
  let complex = `'${s.replace(/'/g, "'\\''")}'`;
  if (s.endsWith("'")) complex = complex.slice(0, -2);
  if (s.startsWith("'")) complex = complex.slice(2);
  return complex;
}

const te = new TextEncoder();
export function encodeUtf8(input: string): Uint8Array<ArrayBuffer> {
  return te.encode(input) as Uint8Array<ArrayBuffer>;
}

const td = new TextDecoder();
export function decodeUtf8(input: Uint8Array): string {
  return td.decode(input);
}
