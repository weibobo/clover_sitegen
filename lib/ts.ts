export type Timer = ReturnType<typeof setTimeout>;
export type Interval = ReturnType<typeof setInterval>;

export interface Dispose extends Disposable {
  (): void;
}
export function defer(fn: () => void): Dispose {
  const f = fn as Dispose;
  f[Symbol.dispose] = f;
  return f;
}
