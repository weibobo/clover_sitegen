# [clover's typescript library]

`lib` is a collection of high-quality typescript libraries for things missing in
either browsers or node.js. originally, these were helper functions used to
create my website, <https://paperclover.net>, but i started wanting them across
projects and at work.

<!--%npm%-->

## contents

all top-level namespaces stand alone as their own projects, and generally do not
depend on each other. there are no external dependencies; code is easy to audit.

<!-- - `fs` - rebuilt api for `node:fs` -->

- `assert.ts`
- `async.ts`
- `error.ts` - interop with the `unknown` type in error handlers
- `log.ts` - logging, terminal i/o, interactive widgets
- `log/headless.ts` - use `log` and `log/progress` without a tty
- `log/stack.ts` - stack trace parse and formatter
- `Lru.ts` - least recently used cache
- `mime.ts` - trimmed database of ext -> mime types
- `node.ts` - the Node.js javascript runtime
- `progress.ts` - cli progress bars, nesting status indication
- `queue.ts` - priority queue with rescheduling
- `render.ts` - html generation with extensions.
- `render/jsx-runtime.ts` - integration with JSX syntax
- `render/meta.ts` - html meta tag generation
- `string.ts`
- `string/ansi.ts` - cursor and color constants
- `subprocess.ts` - rebuilt api for `node:child_process`
- `subprocess/ffmpeg.ts` - spawn and parse progress output
- `ts.ts` typescript types and general purpose code

there is currently no hosted documentation site. please refer to the source
files' comments.

## usage

unless otherwise noted, it is expected to import modules using a namespace
import. function names are often concise to avoid repeating redundant words in
source code.

```ts
import * as queue from "@clo/lib/queue.ts";

// `run` in the context of `queue` conveys more information
const result = await queue.run({ ... });
```

without "barrel" files, using multiple libraries is done by importing each
library separately:

```ts
import * as log from "@clo/lib/log.ts";
// since the namespace cannot be a constructor, capitalized
// filenames indicate the single export to use.
import { Lru } from "@clo/lib/Lru.ts";
```

these patterns developed initially when using a text editor without a language
server, but i found this pattern to be nicer in general for organizing code. it
also resulted in fewer lines spent on imports, and making it much easier to
understand where code comes from. to this extent, all of the library modules are
named as single words so they can be easily imported.

## versioning

these libraries are published as is, **without versioning or maintainance
guarantees**. every version is a breaking major release. please upgrade your
libraries with intent, considering api changes in [readme.changes.md].
individual modules may annotate their intended api and usage stability.

keep in mind there are [known bugs and missing features] in this release.

## contributions

to contribute, please send bug reports or patches to <dev@paperclover.net>. new
features may not be accepted if they are complex and don't further my use cases.

[readme.changes.md]: ./readme.changes.md
[known bugs and missing features]: https://git.paperclover.net/clo/sitegen/issues?state=open&labels=4
[clover's typescript library]: https://git.paperclover.net/clo/sitegen/src/branch/master/lib
