# notable changes in clover's typescript library

## v2

- top level readme now explains general usage patterns.
- rework `log.Scope`, remove self call signature so that the `log` module
  satisfies `log.Scope`, while adding `log` and `debug` for explicit debugging
  logs. documentation prescribes doing `const console = log.scope("module");`.
- add `stack.capture()`
- add `string.escapeRegExp()`

## v1

- new library `assert`
- new library `log`
- new library `packaging`
- new library `queue`
- new library `string`
- new library `ts`
