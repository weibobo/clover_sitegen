export const app = new Hono();

app.post("/file/cotyledon", async (c) => {
  c.res = new Response(null, {
    status: 200,
    headers: {
      "Set-Cookie": "cotyledon=agree; Path=/",
    },
  });
});

app.get("/file/*", async (c, next) => {
  const ua = c.req.header("User-Agent")?.toLowerCase() ?? "";
  const lofi = ua.includes("msie") || false;

  // Discord ignores 'robots.txt' which violates the license agreement.
  if (ua.includes("discordbot")) return c.body("Forbidden", 403);

  let rawFilePath = c.req.path.slice(5) || "/";

  let derivedKey = "";
  if (rawFilePath.includes(":/")) {
    [rawFilePath, derivedKey] = rawFilePath.split(":/") as [string, string];
  }
  // The web file viewer sends urls suffixed with $partial to get HTML partials.
  if (!derivedKey && rawFilePath.endsWith("$partial")) {
    return getPartialPage(c, rawFilePath.slice(0, -"$partial".length));
  }

  // Cotyledon is gated behind a trivial cookie.
  let hasCotyledonCookie = checkCotyledonCookie(c);
  if (isCotyledonPath(rawFilePath)) {
    if (!hasCotyledonCookie) {
      return serveAsset(c, "/file/cotyledon-speedbump", 403);
    } else if (rawFilePath === "/cotyledon") {
      return serveAsset(c, "/file/cotyledon-enterance", 200);
    }
  }
  while (rawFilePath.length > 1 && rawFilePath.endsWith("/")) {
    rawFilePath = rawFilePath.slice(0, -1);
  }
  const file = MediaFile.getByPath(rawFilePath);
  if (!file) return next();

  // The permissions system is currently binary, using the friend auth.
  const permissions = FilePermissions.getByPrefix(rawFilePath);
  if (permissions !== 0) {
    const friendAuthChallenge = requireFriendAuth(c);
    if (friendAuthChallenge) return friendAuthChallenge;
  }

  // File listings
  if (file.kind === MediaFileKind.directory) {
    c.res = await view.serve(c, `file-viewer/${lofi ? "lofi" : "clofi"}`, {
      file,
      hasCotyledonCookie,
    });
    return;
  }

  // Show a directory list for regular files if client accepts HTML.
  // Exceptions:
  // - `?view=download` or `?dl`
  // - Old browsers like Internet Explorer act as `?view=dl`
  let viewMode = c.req.query("view");
  if (c.req.query("dl") != null) viewMode = "download";
  if (lofi) viewMode = file.extension === ".html" ? "embed" : "download";

  if (
    viewMode == null && !derivedKey &&
    c.req.header("Accept")?.includes("text/html")
  ) {
    // cache.prefetch(file);
    c.res = await view.serve(c, "file-viewer/clofi", {
      file,
      hasCotyledonCookie,
    });
    return;
  }
  const download = viewMode === "download";

  // Grab a derived asset if that was requested.
  let { hash, size, date } = file;
  if (derivedKey) {
    const entry = derived.get(file, derivedKey);
    if (entry) {
      ({ hash, size, date, path: derivedKey } = entry);
    } else {
      return next();
    }
  }
  const etag = `"${hash}"`;

  const headers = new Headers({
    Vary: "Accept-Encoding, Accept",
    "Content-Type": mime.for(derivedKey || file.path),
    "Content-Length": size.toString(),
    ETag: etag,
    "Last-Modified": date.toUTCString(),
    "Accept-Ranges": "bytes",
  });
  if (download) {
    headers.set(
      "Content-Disposition",
      `attachment; filename="${file.basename}"`,
    );
  }

  // Etag
  {
    const ifNoneMatch = c.req.header("If-None-Match");
    if (ifNoneMatch && etagMatches(etag, ifNoneMatch)) {
      c.res = new Response(null, {
        status: 304,
        statusText: "Not Modified",
        headers,
      });
      return;
    }
  }

  let status = 200;
  let rangeHeader = c.req.header("Range") ?? null;
  const ifRangeHeader = c.req.header("If-Range");
  if (ifRangeHeader && ifRangeOutdated(file, ifRangeHeader)) {
    // > If the condition is not fulfilled, the full resource is
    // > sent back with a 200 OK status.
    rangeHeader = null;
  }

  let start = 0;
  let end = Infinity;

  // Range requests
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Range_requests
  if (rangeHeader) {
    const ranges = parseRange(rangeHeader, file.size);
    if (ranges?.[0] && ranges.length === 1) {
      start = ranges[0][0];
      end = ranges[0][1];

      status = 206;
      headers.set(
        "Content-Range",
        `bytes ${ranges[0][0]}-${ranges[0][1]}/${file.size}`,
      );
      headers.delete("Content-Length");
    } else {
      // multi-ranges are not supported
      // it could be done by calling `cache.read` multiple times.
    }
  }

  // Head
  if (c.req.method === "HEAD") {
    c.res = new Response(null, { headers, status });
    return;
  }

  const found = await cache.read({
    file,
    size,
    derived: derivedKey,
    hash,
    start,
    end,
  });
  if (!found) {
    return c.json({
      error: "localOnly is enabled and this file is not available",
    }, 500);
  }
  if (status === 200) {
    headers.set("Content-Length", found.size.toString());
  }
  headers.set("Cache-Status", found.src);
  c.res = new Response(found.stream as ReadableStream, {
    headers,
    status,
  });
});

function ifRangeOutdated(file: MediaFile, ifRangeHeader: string) {
  // etag
  if (ifRangeHeader[0] === '"') {
    return ifRangeHeader.slice(1, -1) !== file.hash;
  }
  // date
  return new Date(ifRangeHeader) < file.date;
}

/** The end is inclusive */
type Ranges = Array<[start: number, end: number]>;

function parseRange(rangeHeader: string, fileSize: number): Ranges | null {
  const [unit, ranges] = rangeHeader.split("=");
  if (!ranges) return null;
  if (unit !== "bytes") return null;

  const result: Array<[start: number, end: number]> = [];
  const rangeParts = ranges.split(",");

  for (const range of rangeParts) {
    const split = range.split("-");
    const [start, end] = split;
    if (!start || !end) return null;
    if (start === "" && end === "") return null;
    const parsedRange: [number, number] = [
      start === "" ? fileSize - +end : +start,
      end === "" ? fileSize - 1 : +end,
    ];
    result.push(parsedRange);
  }

  // Validate that ranges do not intersect
  result.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < result.length; i++) {
    if (UNWRAP(result[i])[0] <= UNWRAP(result[i - 1])[1]) {
      return null;
    }
  }

  return result;
}

function checkCotyledonCookie(c: Context) {
  const cookie = c.req.header("Cookie");
  if (!cookie) return false;
  const cookies = cookie.split("; ").map((x) =>
    x.split("=") as [k: string, v?: string]
  );
  return cookies.some(
    (kv) => kv[0].trim() === "cotyledon" && kv[1]?.trim() === "agree",
  );
}

function isCotyledonPath(path: string) {
  if (path === "/cotyledon") return true;
  const year = path.match(/^\/(\d{4})($|\/)/);
  if (!year) return false;
  const yearInt = parseInt(UNWRAP(year[1]));
  if (yearInt < 2025 && yearInt >= 2017) return true;
  return false;
}

function getPartialPage(c: Context, rawFilePath: string) {
  if (isCotyledonPath(rawFilePath)) {
    if (!checkCotyledonCookie(c)) {
      let root = Speedbump();
      // Remove the root element, it's created client side!
      root = root[2].children as render.Element;

      const html = render.sync(root).text;
      c.header("X-Cotyledon", "true");
      return c.html(html);
    }
  }

  const file = MediaFile.getByPath(rawFilePath);
  const permissions = FilePermissions.getByPrefix(rawFilePath);
  if (permissions !== 0) {
    const friendAuthChallenge = requireFriendAuth(c);
    if (friendAuthChallenge) return friendAuthChallenge;
  }
  if (rawFilePath.endsWith("/")) {
    rawFilePath = rawFilePath.slice(0, -1);
  }
  if (!file) {
    return c.json({ error: "File not found" }, 404);
  }

  const r = render.init(false, []);
  let root = render.resolveNode(
    r,
    <MediaPanel
      file={file}
      isLast
      activeFilename={null}
      hasCotyledonCookie={rawFilePath === "" && checkCotyledonCookie(c)}
    />,
  );
  // Remove the root element, it's created client side!
  root = (root as render.ResolvedElement)[3];

  return c.html(render.stringifyNode(root));
}

import { type Context, Hono } from "hono";

import * as render from "lib/render.ts";
import { etagMatches, serveAsset } from "#sitegen/assets";
import * as view from "#sitegen/view";
import * as mime from "lib/mime.ts";

import { requireFriendAuth } from "@/friend-auth.ts";
import { MediaFile, MediaFileKind } from "@/file-viewer/models/MediaFile.ts";
import { FilePermissions } from "@/file-viewer/models/FilePermissions.ts";
import { MediaPanel } from "@/file-viewer/views/clofi.tsx";
import { Speedbump } from "@/file-viewer/cotyledon.tsx";
import * as cache from "@/file-viewer/cache.ts";
import * as derived from "@/file-viewer/models/derived.ts";
import { UNWRAP } from "lib/assert.ts";
