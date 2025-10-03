// This file allows using Node.js in combination with
// all available plugins. Usage: "node run <script>"
import * as zlib from "node:zlib";
import * as url from "node:url";
import * as fs from "node:fs";
import * as os from "node:os";
import process from "node:process";

// Disable experimental warnings (Type Stripping, etc)
const { emit: originalEmit } = process;
const warnings = ["ExperimentalWarning"];
process.emit = function (event, error) {
  return event === "warning" && warnings.includes(error.name)
    ? false
    : originalEmit.apply(process, arguments);
};

try {
  // fails in a runtime without ts support
  await import("#debug");

  // required APIs
  ASSERT(zlib.zstdCompress);

  // seems to fail in bun
  (await import("source-map-support")).install({ hookRequire: true });
} catch (e) {
  const brand = process.versions.bun
    ? `bun ${process.versions.bun}`
    : process.versions.deno
    ? `deno ${process.versions.deno}`
    : null;
  const brandText = brand ? ` (${brand})` : "";
  globalThis.console.error(
    `sitegen depends on a node.js v24. your runtime is missing features.\n` +
      `this is node.js version ${process.version}${brandText}\n\n` +
      `get node.js --> https://nodejs.org/en/download/current\n`,
  );
  console.error(e);
  process.exit(1);
}

// Init hooks
const hot = await import("./framework/hot.ts");

const log = hot.load("./lib/log.ts");
console.info = log.info;
console.warn = log.warn;
console.error = log.error;
console.debug = log.scoped("debug");
console["log"] = console.debug;

process.on("uncaughtException", (error) => {
  console.error(error);
  process.exit(1);
});

if (fs.existsSync(".env")) {
  const env = fs.readFileSync(".env", "utf-8").split("\n").map((x) =>
    x.trim().split("=")
  );
  for (const [k, v] of env) {
    process.env[k] = v;
  }
}

// Load with hooks
if (process.argv[1].startsWith(import.meta.filename.slice(0, -".js".length))) {
  if (process.argv.length == 2) {
    log.error("usage: node run <script> [...args]");
    process.exit(1);
  }
  let found;
  for (const dir of ["./", "./src/", "./framework/"]) {
    try {
      found = hot.resolveFrom(import.meta.filename, dir + process.argv[2]);
      break;
    } catch (e) {
      continue;
    }
  }
  if (!found) {
    log.error("Cannot find script: " + process.argv[2]);
    process.exit(1);
  }
  process.argv = [process.argv[0], ...process.argv.slice(2)];
  try {
    const mod = await hot.load(found);
    if (mod.main) mod.main();
    else if (mod.default?.fetch) {
      const protocol = "http";
      const { serve } = hot.load("@hono/node-server");
      serve(
        {
          fetch: mod.default.fetch,
          port: mod.port ?? 3000,
        },
        ({ address, port }) => {
          if (address === "::" || address === "127.0.0.1") {
            address = os.hostname().replace(/\.local$/, "");
          }
          log.info(
            url.format({
              protocol,
              hostname: address,
              port,
            }),
          );
        },
      );
    } else {
      log.warn(
        hot.load("path").relative(".", found),
        'does not export a "main" function',
      );
    }
  } catch (e) {
    log.error(e);
  }
}

export { hot };
