/**
 * functions to load Node.js apis via `globalThis.process`. trivially bundlable
 * for the browser. does not depend on `@types/node` and does not intend to
 * define types for the entire api. Instead, this is used for other library
 * modules like `lib/log.ts` to bind to the system.
 * @module
 */

export type ErrorCode =
  | keyof typeof import("node:os").constants.errno
  | (string & {});

export const process: Process | undefined =
  (globalThis as typeof globalThis & { process?: Process }).process;

interface Process {
  getBuiltinModule<K extends keyof Builtins>(name: K): Builtins[K] | null;
  binding<K extends keyof Bindings>(name: K): Bindings[K] | null;
  addListener(event: string, callback: () => void): this;

  stdout: Tty;
  stderr: Tty;
}

interface Tty {
  isTTY: boolean;
  columns: number;
  rows: number;
  addListener(event: string, callback: () => void): this;
  write(text: string | Uint8Array): void;
}

/**
 * Subset of Node.js builtin types needed to not depend on the problematic
 * "@types/node" package.
 */
interface Builtins {
  "fs": {
    existsSync(file: string): boolean;
    readFileSync(file: string, encoding: "utf-8"): string;
    readFileSync(file: string): Uint8Array;
  };
  "path": {
    isAbsolute(file: string): boolean;
    dirname(file: string): string;
    basename(file: string): string;
    join(...parts: string[]): string;
    sep: string;
  };
  "util": {
    formatWithOptions(
      options: { colors?: boolean },
      ...args: unknown[]
    ): string;
  };
}
/**
 * Subset of Node.js binding types
 */
interface Bindings {
  /**
   * key value mapping of internal module id to its source code.
   *
   *     { "fs": "// Copyright Joyent, Inc. and other Node contributors.\n...
   */
  "natives": Partial<Record<string, string>>;
}

export function builtin<K extends keyof Builtins>(name: K): Builtins[K] | null {
  return process?.getBuiltinModule(name) ?? null;
}

export function binding<K extends keyof Bindings>(name: K): Bindings[K] | null {
  try {
    return process?.binding(name) ?? null;
  } catch {
    return null;
  }
}
