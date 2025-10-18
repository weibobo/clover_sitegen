// This is the main file for paperclover.net's server.
const app = new Hono();
const console = log.scoped("http");

// Middleware
app.use(trimTrailingSlash());
app.use(removeDuplicateSlashes);
app.use(logger((msg) => msg.startsWith("-->") && console.info(msg.slice(4))));
app.use(admin.middleware);

// Backends
app.route("", require("./q+a/backend.ts").app);
app.route("", require("./file-viewer/backend.tsx").app);
app.route("", require("./friend-auth.ts").app);
app.route("", require("./backend-extra.ts").app);

// Asset middleware has least precedence
app.use(assets.middleware);

// Asset Aliases
app.get(
  "/apple-touch-icon-precomposed.png",
  (c) => assets.serveAsset(c, "/apple-touch-icon.png"),
);
app.get(
  "/apple-touch-icon-57x57.png",
  (c) => assets.serveAsset(c, "/apple-touch-icon.png"),
);
app.get(
  "/apple-touch-icon-57x57-precomposed.png",
  (c) => assets.serveAsset(c, "/apple-touch-icon.png"),
);

// Handlers
app.notFound(assets.notFound);

export default app;

async function removeDuplicateSlashes(c: Context, next: Next) {
  const path = c.req.path;
  if (/\/\/+/.test(path)) {
    const normalizedPath = path.replace(/\/\/+/g, "/");
    const query = c.req.query();
    const queryString = Object.keys(query).length > 0
      ? "?" + new URLSearchParams(query).toString()
      : "";
    return c.redirect(normalizedPath + queryString, 301);
  }
  await next();
}

import { type Context, Hono, type Next } from "#hono";
import { logger } from "hono/logger";
import { trimTrailingSlash } from "hono/trailing-slash";
import * as assets from "#sitegen/assets";
import * as admin from "./admin.ts";
import * as log from "lib/log.ts";
