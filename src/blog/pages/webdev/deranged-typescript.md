- imports at the bottom
  - order your file by importance.
  - 'G' to jump to imports, etc
  - prefer namespace imports
    - easier to type and refactor. easier to read.
- large files are okay
  - all files are their own library
  - split files up by making components modular, not by "oh it's too big"
  - engine/render.ts is a standalone library, in order to split JSX, Suspense,
    and Marko out, the main file was made modular.
- lowercase
- name objects ultra-concisely
  - filenames are often one word describing what they contain
  - avoid useless descriptors like "utils", "helpers", and "data"
  - examples
    - async.ts contains all the async library functions.
    - watch.ts contains the file watcher and watch-reload mode.
    - render.*, Io
- be ultra-concise in comments
- no "discarded" variables, embrace `void x`
  - makes code more readable
  - note how i want to write a lint for this
  - note the one proposal i want about void
- push the ts inference engine (as const, ReturnType, etc)
  - reduces how much you repeat yourself making it easier to refactor things
  - use the code as the source of truth
- push the ts inference engine (generics)
  - do not implement crazy things with the TS engine, instead use generic input
    types, and then use regular control to narrow and transform the return type.
    source of truth is your code.
- UNWRAP, ASSERT utility globals are amazing
  - ban postfix '!'
  - stripped for production frontend builds
- destructure often
  - use the one example from work lol
- package.json "imports" are amazing
  - remapping
  - implementation switching
  - testing
- embrace the web and node.js APIs
  - sitegen relies on so many node features that bun and deno fail to run it.
  - overlay modules are great
- avoid dependencies
  - once you build your own mini standard library you win
  - talk about regrets with mdx

## imports at the bottom

Here is an abridged version of my website's `backend.ts`. When reading it from
top to bottom it is immediately obvious that it is a Hono web server.

```ts
// This is the main file for paperclover.net's server.
const app = new Hono();
const logHttp = console.scoped("http", { color: "magenta" });

// Middleware
app.use(...);
...

// Backends
app.route("", require("./q+a/backend.ts").app);
...

export default app;

...

import { type Context, Hono, type Next } from "#hono";
import { logger } from "hono/logger";
import { trimTrailingSlash } from "hono/trailing-slash";
import * as assets from "#sitegen/assets";
import * as admin from "./admin.ts";
import * as console from "@paperclover/console";
```

Since `import`/`export` statements are hoisted like `var` and `function`, the
position of these statements within the file does not matter. The imported
modules have to be loaded first before this file can start. With this, I've
found it nicer to sort the file by _importance_ rather than by arbitrary rules
dictated by how C-style `#include`s worked.

Start with a documentation comment, then the most important
functions/variables/types, sort the file by importance. Imports are not really
important since you very quickly get to know where common namespaces come from.
And since they're at the bottom, you can just press `G` in Vim or `CMD+Down` on
the Mac to scroll to the end of the file.
