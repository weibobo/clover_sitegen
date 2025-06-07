declare function UNWRAP<T>(value: T | null | undefined): T;
declare function ASSERT(value: unknown, ...log: unknown[]): asserts value;

type Timer = ReturnType<typeof setTimeout>;
