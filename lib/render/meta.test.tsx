// every metadata render requires a base URL
const base: meta.Template = {
  base: new URL("https://paperclover.net"),
};

test("default", () =>
  assert.equal(
    meta.render({ title: "my website <3" }, base),
    "<title>my website &lt;3</title>" +
      '<meta name=viewport content="width=device-width, initial-scale=1.0">',
  ));
test("some other meta tags", () =>
  assert.equal(
    meta.render(
      {
        title: "hello",
        description: "my website is a place to be",
        canonical: "/",
      },
      base,
    ),
    "<title>hello</title>" +
      '<meta name=description content="my website is a place to be">' +
      '<meta name=viewport content="width=device-width, initial-scale=1.0">' +
      '<link rel=canonical href="https://paperclover.net/">',
  ));
test("automatic embed with '{}'", () =>
  assert.equal(
    meta.render(
      {
        title: "main title",
        description: "main description",
        embed: {},
      },
      base,
    ),
    "<title>main title</title>" +
      '<meta name=description content="main description">' +
      '<meta name=viewport content="width=device-width, initial-scale=1.0">' +
      "<meta name=og:type content=website>" +
      '<meta name=og:title content="main title">' +
      '<meta name=og:description content="main description">' +
      "<meta name=twitter:card content=summary>" +
      "",
  ));

import { test } from "node:test";
import assert from "node:assert";
import * as meta from "lib/render/meta.ts";
