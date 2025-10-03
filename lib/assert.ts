/**
 * assertions and type narrowing helpers.
 * intended to be imported by symbol.
 * @module
 */

/** assert that `condition` is truthy. */
export function ASSERT(condition: unknown, msg?: Message): asserts condition {
  if (!condition) {
    throw new Error(msg ? messageToString(msg) : "Assertion Error");
  }
}

/** assert that `nullable` is non-null, returning a non-nullable T. */
export function UNWRAP<T>(nullable: T | null | undefined, msg?: Message): T {
  if (nullable == null) {
    throw new Error(
      `Unexpected ${nullable}${msg ? `: ${messageToString(msg)}` : ""}`,
    );
  }
  return nullable;
}

/** assert that `number` is not NaN. */
export function FINITE(number: number, msg?: Message): number {
  if (Number.isNaN(number)) {
    throw new Error(`Unexpected NaN${msg ? `: ${messageToString(msg)}` : ""}`);
  }
  return number;
}

/** assert that a `default` case in a switch is never reached. */
export function unreachableCase(value: never): never {
  throw new Error(`Unexpected value in switch: ${inspect(value as unknown)}`);
}

/** message called if function; then string printed as is or util inspectified */
type Message = string | (() => string | unknown) | unknown;

function messageToString(msg: Message) {
  if (typeof msg === "function") msg = (msg as () => Message)();
  return typeof msg === "string" ? msg : inspect(msg);
}

function inspect(object: unknown) {
  try {
    return require("node:util").inspect(object);
  } catch {
    return typeof object;
  }
}
