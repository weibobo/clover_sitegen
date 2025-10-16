export type Timer = ReturnType<typeof setTimeout>;
export type Interval = ReturnType<typeof setInterval>;

/**
 * redeclared here because it is only provided by `lib: ["dom"]` and not
 * the JavaScript standard types.
 */
export interface VoidFunction {
  (): void;
}

/** Convenience type. Construct with `defer` */
export interface Dispose extends Disposable, VoidFunction {}

/**
 *    using _ = ts.defer(() => { ... });
 *
 * Additionally, this can be used to construct the convenience type
 * `ts.Dispose`
 */
export function defer(fn: () => void): Dispose {
  const f = fn as Dispose;
  f[Symbol.dispose] = f;
  return f;
}
