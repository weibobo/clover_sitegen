# notable changes in clover's typescript library

## v3

### breaking

- `log` dispatching reworked
  - delete `log/headless.ts` by moving it into `log`
  - headless scopes now emit `log.Message` objects instead of ANSI text,
    templating is done in the consumer of the headless logging scope.
- `progress` had everything besides `start` and `Node` heavily altered
  - promote to top level namespace `lib/progress.ts`
  - `.SortNode` -> `.ReadOnlyNode`
  - `.getUnicodeBar` -> `.formatUnicodeBar`
  - rework headless rendering story, rename `.Headless` -> `.Root`
    - `.rootFromWidgetHost` to source from a widget host
  - remove `.internals`, use `.Root`

### features

- new library `Events.ts`
- new library `stream.ts`
- `progress` has expanded documentation and use cases.
  - create headless nodes with `Root` (subclass of `Events`)
  - streaming over the wire via `encodeEventStream`, `encodeEventStream`,
    `encodeByteStream`, `encodeByteStream`. these APIs produce JSON and Binary
    `ReadableStream`s. with work to make `log` better supported in the browser,
    progress streams are fully consumable from within a web browser.
  - `.attach` to display a decoded root
  - expose `.formatAnsi` for external use
- `log` slowly reaches towards maturity
  - add `.tee` (and `log.Scope.tee`)
  - in Node.js, `log` will inject into `console.*` to prevent interweaving logs
    with widget output text. this injection is enabled regardless of if widgets
    are actually running, but do not otherwise change their behavior.
  - `log` scopes render differently in the terminal now
  - browser support by calling the correct `console` api to signal warnings and
    errors correctly.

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
