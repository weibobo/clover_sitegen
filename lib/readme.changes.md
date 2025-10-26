# notable changes in clover's typescript library

## v3

### breaking

- promote `log/progress.ts` to top level `progress.ts`
- rework Log dispatching
  - delete `log/headless.ts` by moving it into `log`
  - headless scopes now emit `log.Message` objects instead of ANSI text,
    templating is done in the consumer of the headless logging scope.

### features

- add `log.tee` (and `log.Scope.tee`)
- `log` in Node.js will inject into `console.*` to prevent interweaving logs
  with widget output text. this injection is enabled regardless of if widgets
  are actually running, but do not otherwise change their behavior.
- `log` scopes render differently in the terminal now
- `log` in the browser will call the correct 

## v2

### breaking

- rework `log.Scope`, remove self call signature so that the `log` module
  satisfies `log.Scope`, while adding `log` and `debug` for explicit debugging
  logs. documentation prescribes doing `const console = log.scope("module");`.
- remove `packaging.ts`
- move `log/ansi.ts` into `string/ansi.ts`
- move ansi related `string.ts` functions into `string/ansi.ts`

### features

- top level readme now explains general usage patterns. more docs overall.
- new library `render`
- new library `async.ts`
- new library `Lru.ts`
- new library `mime.ts`
- new library `render.ts`, `render/jsx-runtime.ts`, `render/meta.ts`
- new library `node.ts`
- new library `subprocess.ts`, `subprocess/ffmpeg.ts`
- add `string.escapeRegExp()`
- add `stack.capture()`

## v1

- new library `assert.ts`
- new library `log.ts`
- new library `packaging.ts`
- new library `queue.ts`
- new library `string.ts`
- new library `ts.ts`
