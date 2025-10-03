// # `mime.for`
// Retrieves the 'Content-Type' header to use given a file extension.
test("for", () => {
  // accepts extension as string
  assert.equal(mime.for("txt"), "text/plain");
  // accepts
  assert.equal(mime.for(".xml"), "application/xml");
  // accepts file path
  assert.equal(mime.for("filename.xml"), "application/xml");
  assert.equal(mime.for("a.directory/.xml"), "application/xml");
  // accepts absolute file path
  assert.equal(mime.for("/path/to/filename.xml"), "application/xml");
  assert.equal(mime.for("C:\\path\\to\\filename.xml"), "application/xml");

  // rss is special-cased
  assert.equal(mime.for("rss.xml"), "application/rss+xml");

  // supports modern innovations
  assert.equal(mime.for(".avif"), "image/avif");
  assert.equal(mime.for(".jxl"), "image/jxl");

  // fallback
  assert.equal(mime.for(".unknown"), "application/octet-stream");
});

import { test } from "node:test";
import assert from "node:assert";
import * as mime from "lib/mime.ts";
