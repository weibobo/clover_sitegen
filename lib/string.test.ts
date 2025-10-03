test("countNewlines", () => {
  assert.equal(string.countNewlines("line 1\nline 2\nline 3"), 2);
  assert.equal(string.countNewlines(""), 0);
});
test("escapeRegExp", () => {
  assert.equal(
    string.escapeRegExp("delete * from users where id = $id"),
    "delete \\* from users where id = \\$id",
  );
});
test("escapeShellArgument", () => {
  // escapeShellArgument leaves it alone when the input is trivial
  assert.equal(string.escapeShellArgument("test"), "test");
  assert.equal(string.escapeShellArgument("abc/file.@.txt"), "abc/file.@.txt");

  // it adds quotes when there are spaces and globs
  assert.equal(
    string.escapeShellArgument("hello world"),
    "'hello world'",
  );

  // handles other cases
  assert.equal(
    string.escapeShellArgument(
      'delete * from "users" where "username" = \'clover\'',
    ),
    "'delete * from \"users\" where \"username\" = '\\''clover'\\'",
  );
  assert.equal(string.escapeShellArgument("'string"), '"\'string"');
  assert.equal(string.escapeShellArgument("'str\"ing"), "\\''str\"ing'");
});

import { test } from "node:test";
import assert from "node:assert";
import * as string from "lib/string.ts";
