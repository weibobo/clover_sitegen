export type Timer = ReturnType<typeof setTimeout>;
export type Interval = ReturnType<typeof setInterval>;
/** opposite of the built-in `Readonly` type */
export type Writeable<T> = { -readonly [P in keyof T]: T[P] };
/** opposite of the built-in `Readonly` type, but recursive */
// TODO: tuples?
export type DeepWriteable<T> = {
  -readonly [P in keyof T]: T[P] extends ReadonlyArray<infer I> ? Array<I>
    : DeepWriteable<T[P]>;
};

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
