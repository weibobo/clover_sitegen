/**
 * Helper functions for dealing with the `unknown` type, mainly in `catch`
 * blocks or promise rejection callbacks.
 *
 * @module
 */

/** extra fields on errors are extremely helpful for debugging. */
export interface Error extends globalThis.Error {
  [metadata: string]: unknown;
}

/** retrieve an error message from any value */
export function message(error: unknown): string {
  const message = (error as { message: unknown })?.message ?? error;
  try {
    return typeof message === "string" ? message : JSON.stringify(message);
  } catch {}
  try {
    return String(message);
  } catch {}
  return `Could not stringify error message ${typeof message}`;
}

/** retrieve an error-like object from any value. Useful to check fields. */
export function obj(error: unknown): { message: string } & Partial<Error> {
  if (error instanceof Error) return error as Error;
  return {
    message: message(error),
    ...(typeof error === "object" && error),
  };
}

/** node.js error codes are string values on the `.code` property. */
export function code(error: unknown): node.ErrorCode | null {
  const code = (error as { code: unknown })?.code;
  return typeof code === "string" ? code : null;
}

/** attach extra fields and rethrow a value. */
export function rethrowWithMetadata(
  err: unknown,
  meta: Record<string, unknown>,
): never {
  const error = err && typeof err === "object" ? err : new Error(message(err)); // no stack trace :/
  Object.assign(error, meta);
  throw error;
}

import type * as node from "lib/node.ts";
