declare function UNWRAP<T>(value: T | null | undefined, ...log: unknown[]): T;
declare function ASSERT(value: unknown, message?: string): asserts value;

type Timer = ReturnType<typeof setTimeout>;
type Awaitable<T> = T | Promise<T>;
