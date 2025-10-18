export const app = new Hono();

app.get("/extra/secret-message", async (c) => {
  const { key } = c.req.query();
  if (!key || !key.match(/^[a-z0-9]+$/)) {
    return c.text("400 bad request", { status: 400 });
  }
  const text = await Path.resolve(".clover/secret-message", key)
    .readIfExists("utf-8");
  if (text) return c.text(text);
  return c.text("401 not authorized", { status: 401 });
});
app.post("/admin/extra/secret-message", async (c) => {
  const key = c.req.query("key");
  if (!key || !key.match(/^[a-z0-9]$/)) {
    return c.text("400 bad request", { status: 400 });
  }
  await Path.resolve(".clover/secret-message", key)
    .writeMkdir(await c.req.text());
  return c.text("ok", { status: 200 });
});

import { Path } from "#sitegen/path";
import { Hono } from "hono";
