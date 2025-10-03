test("widthInTerminal", () => {
  assert.equal(
    ansi.widthInTerminal("snowmobile"),
    10,
  );
  assert.equal(
    ansi.widthInTerminal("🏳️‍⚧️ " + ansi.style(ansi.bold, "rights")),
    9,
  );
});
test("trimToWidth", () => {
  assert.equal(
    ansi.trimToWidth("snowmobile", 6),
    "snowmo",
  );
  assert.equal(
    ansi.trimToWidth("🏳️‍⚧️ " + ansi.style(ansi.bold, "rights"), 5),
    "🏳️‍⚧️ " + ansi.bold + "ri" + ansi.reset,
  );
});

import { test } from "node:test";
import assert from "node:assert";
import * as ansi from "lib/string/ansi.ts";
