// implements the file viewer's cache. there are two primary exports:
// - `cache.read(...)` to read a file, caching it
// - TODO: `cache.prefetch(...)` to prefetch a file, placing it in the disk cache.
//
// in local mode, the cache layer reads directly the mounted network share.
// when unavailable, it fetches from the Source of Truth, caching its
// results on disk. one `Lru` is used to keep the most relevant files in
// the store, while another one is used to re-use file descriptors.
//
// the cache handles concurrent requests to the same disk entry by placing
// its file descriptor in "w+" mode for reading and writing. this way, the
// second request can read from the same file descriptor that the first
// request is writing into. large files are never buffered entirely in
// memory, which should keep memory usage low.
//
// as a measure to make this potentially more memory efficient, the buffer
// objects given by node:fs/node:http streams -- which are re-allocated for
// every read -- are weakly held when written and reused when reading. this
// somewhat avoids file reads in concurrent access situations.
const console = log.scoped("cache");

export type Source =
  | "local" // local mode
  | "hit" // cache hit
  | "pending" // cache hit but the file is still being loaded
  | "ignored" // file too big
  | "contended" // could not write disk because too many ongoing downloads
  | "ratelimit" // the user is ratelimited for inserting files
  | "miss"; // cache miss, disk cache is created

// to download protected files from the source of truth -- for example files
// used on the private blog for friends -- its token is required.
const token = process.env.CLOVER_SOT_KEY ?? null;
const sotUrl = new URL(
  process.env.CLOVER_SOT_URL ?? "https://db.paperclover.net",
).toString().replace(/\/+$/g, "");
if (!token) console.warn("Missing CLOVER_SOT_KEY, cannot host protected files");

const diskCacheRoot = openDiskCache();
const diskCacheState = diskCacheRoot.join("state.json");
const capacityInBytes = 8 * 1024 * 1024 * 1024;

const derivedFileRoot = new Path(paths.derivedFileRoot).ifExistsSync();
const rawFileRoot = new Path(paths.rawFileRoot).ifExistsSync();

const diskCache = new Lru<Path, DiskFile>({
  capacity: capacityInBytes,
  sizeFn: ({ size }) => size,
  delete: (_, path) => deleteCachedPath(path),
});

// When reading from the disk cache, file descriptors are ref-counted in `fds`,
// and held open in the `fdsCache` lru when no references.
const fdsCache = new Lru<Path, number>({
  capacity: 64,
  delete: (value) => void fsCallbacks.closeSync(value),
});
const fds = new Map<Path, Awaitable<RefCountFile>>();

const parallelRequests = new Map<string, Promise<http.IncomingMessage>>();

// Revive disk cache state
revive: {
  try {
    const state = diskCacheState
      .readIfExistsSync<Lru.Serialized<string, number>>("json");
    if (!state) break revive;
    const missing = new Set(diskCacheRoot.readDirSync().map((c) => c.base));
    missing.delete(diskCacheState.base);
    diskCache.revive(state, {
      map(k: string, v: number) {
        const path = new Path(k);
        try {
          const { size } = path.statSync();
          if (size !== v) return null;
          if (!missing.delete(k)) return null;
          return [
            path,
            { size, written: new async.Watch(size), memory: new Map() },
          ];
        } catch {
          return null;
        }
      },
    });
    // Delete unreferenced files
    for (const missingFile of missing) {
      try {
        diskCacheRoot.join(missingFile).deleteSync();
      } catch {}
    }
  } catch (err) {
    console.warn("Failed to restore file viewer cache", err);
  }
}

export interface Options {
  file: MediaFile;
  /** If set, fetches the derived asset instead. */
  derived: string | null;
  size: number;
  hash: string;
  start: number;
  /** exclusive. ex: [10, 30] skips ten bytes then grabs 20 */
  end: number;
  noWrite?: boolean;
  localOnly?: boolean;
}

/**
 * Read a value from file store, potentially fetching from the Source of Truth.
 * `null` if a derived asset does not exist
 */
export async function read(
  { file, derived, hash, size, start, end, noWrite, localOnly }: Options,
): Promise<{ stream: ReadableStream; src: Source; size: number } | null> {
  const rel = derived ? `${file.path}$/${derived}` : file.path;

  // Serve from local network share if it is mounted.
  const localFile = derived
    ? derivedFileRoot?.join(derived)
    : rawFileRoot?.join(file.path);
  local: {
    if (!localFile) break local;
    if (process.env.CLOVER_SOT_FORCE) break local;
    let size: number;
    try {
      ({ size } = await localFile.stat());
    } catch (err) {
      if (error.code(err) === "ENOENT") {
        console.warn(`missing local file: ${localFile}`);
        break local;
      }
      throw err;
    }
    const fileStream = await readStream(localFile, { start, end });
    if (!fileStream) break local;
    console.info(`from local: ${rel} ` + localFile);
    return {
      stream: stream.Readable.toWeb(fileStream),
      size,
      src: "local",
    };
  }

  if (localOnly) return null;

  // Disk cache
  const diskPath = diskCacheRoot.join(hash);
  let diskFile = diskCache.get(diskPath);
  if (diskFile) {
    const lock = diskCache.lock(diskPath);
    const diskStream = await readStream(diskPath, {
      ref: diskFile,
      start: start,
      end: end,
      lock,
    });
    if (diskStream) {
      const isPending = diskFile.written.value !== diskFile.size;
      console.info(`from ${isPending ? "pending " : ""}disk cache: ${rel}`);
      return {
        stream: stream.Readable.toWeb(diskStream),
        src: isPending ? "pending" : "hit",
        size: diskFile.size,
      };
    } else {
      diskCache.delete(diskPath);
    }
  }

  // Fetch the source of truth
  const suffix = derived ? ":/" + derived.split("/").slice(1).join("/") : "";
  const url = `${sotUrl}/file${file.path}${suffix}`;

  // Do not cache large assets
  if (size > 1_000_000_000) {
    console.info(`skipping disk cache due to large asset: ${rel}`);
    return {
      stream: fetchAndSlice(rel, url, start, end),
      size,
      src: "ignored",
    };
  }
  // Bail out of the disk cache if it is contended
  if (diskCache.unlockedCapacity < size) {
    console.info(`skipping disk cache due to contention: ${rel}`);
    return {
      stream: fetchAndSlice(rel, url, start, end),
      size,
      src: "contended",
    };
  }
  // IPs which request too many cache misses are temporarily
  // banned from writing into the disk cache to avoid abuse.
  if (noWrite) {
    console.info(`skipping disk cache due to config: ${rel}`);
    return {
      stream: fetchAndSlice(rel, url, start, end),
      size,
      src: "ratelimit",
    };
  }

  // Create a disk cache entry;
  // Tee the stream to both the request and the filesystem.
  diskFile = { size, written: new async.Watch(0), memory: new Map() };
  diskCache.set(diskPath, diskFile);
  const lock = diskCache.lock(diskPath);
  return fetchAndStore(rel, url, size, diskPath, diskFile, start, end, lock);
}

async function fetchAndStore(
  rel: string,
  url: string,
  size: number,
  diskPath: Path,
  diskFile: DiskFile,
  start: number,
  end: number,
  lock: Lock,
) {
  try {
    let response = await fetch(rel, url);
    const { statusCode } = response;
    if (statusCode !== 200) {
      const text = await new Response(response as unknown as Blob).text();
      const msg =
        `Source of Truth responded with status ${statusCode}: ${text}`;
      console.error(msg);
      throw new Error("Source of Truth is unavailable");
    }
    const writer = await writeStream(diskPath, response, diskFile, lock);
    writer.on("error", () => {
      diskCache.delete(diskPath);
      diskFile.written.value = Infinity;
    });

    return { stream: sliceStream(response, start, end), size, src: "miss" };
  } catch (e) {
    lock();
    throw e;
  }
}

async function fetch(rel: string, url: string, headers?: {}) {
  let promise = !headers ? parallelRequests.get(url) : null;
  if (promise) {
    console.info(`from other response: ${rel}`);
    return await promise;
  } else {
    console.info(`cache miss: ${rel}`);
    promise = httpGet(url, {
      headers: {
        ...token ? { Authorization: token } : null,
        ...headers,
      },
    });
    if (!headers) parallelRequests.set(url, promise);
    const response = await promise;
    if (!headers) parallelRequests.delete(url);
    return response;
  }
}

async function fetchAndSlice(
  rel: string,
  url: string,
  start: number,
  end: number,
) {
  const headers = start !== 0 || end !== Infinity
    ? { "Clover-Start": String(start), "Clover-End": String(end) }
    : null;
  return stream.Readable.toWeb(await fetch(rel, url, headers));
}

export function sliceStream(
  readable: stream.Readable,
  start: number,
  end: number,
): Readable {
  const length = end === Infinity ? Infinity : end - start;
  let recieved = 0;
  let sent = 0;

  const transform = new stream.Transform({
    transform(chunk: Buffer, _, callback) {
      const chunkEnd = recieved + chunk.length;

      if (chunkEnd <= start) {
        recieved = chunkEnd;
        callback();
        return;
      }

      if (sent >= length) {
        callback();
        return;
      }

      const sliceStart = Math.max(0, start - recieved);
      const remaining = length - sent;
      const sliceEnd = end === Infinity
        ? chunk.length
        : Math.min(chunk.length, sliceStart + remaining);

      const slice = chunk.slice(sliceStart, sliceEnd);
      sent += slice.length;
      recieved = chunkEnd;

      this.push(slice);

      callback();
    },
  });

  readable.on("error", (err) => transform.destroy(err));

  return readable.pipe(transform);
}

interface DiskFile {
  size: number;
  written: async.Watch<number>;
  memory: Map<number, WeakRef<Buffer>>;
}

function httpGet(url: string, options: https.RequestOptions) {
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    const request = (url.startsWith("https://") ? https : http).get(
      url,
      options,
    );
    request.on("response", resolve);
    request.on("error", reject);
  });
}

const finalization = new FinalizationRegistry(
  ([map, key]: [Map<number, unknown>, number]) => {
    map.delete(key);
  },
);

const openFile = util.promisify(fsCallbacks.open);

function deleteCachedPath(path: Path) {
  try {
    fdsCache.delete(path);
  } catch {}
  try {
    path.deleteSync();
  } catch {}
}

interface RefCountFile {
  fd: number;
  refs: number;
}

function openDiskCache() {
  const clover = ".clover", fileCache = "file-viewer";
  const split = import.meta.filename.split(Path.sep);
  const index = split.indexOf(".clover");
  return index === -1
    ? Path.createDirSync(clover, fileCache)
    : Path.createDirSync(split.slice(0, index + 1).join(Path.sep), fileCache);
}

function writeDiskCache() {
  const serialized = diskCache.serialize({
    map(path, { size, written }) {
      if (size !== written.value) return null;
      return [path.toString(), size];
    },
  });
  diskCacheState.writeJsonFile(serialized)
    .catch((err) =>
      console.error(`Failed to write ${diskCacheState.relative()}:`, err)
    );
}

async function getHandle(path: Path, flag: string, unlockOnFail?: Disposable) {
  let handle: RefCountFile | null = null;
  try {
    handle = await fds.get(path) ?? null;
    if (!handle) {
      const cached = fdsCache.get(path);
      if (cached) {
        fds.delete(path);
        fds.set(path, handle = { fd: cached, refs: 0 });
      } else {
        const promise = openFile(path.raw, flag)
          .then((fd) => ({ fd, refs: 0 }))
          .catch((err) => {
            fds.delete(path);
            throw err;
          });
        fds.set(path, promise);
        fds.set(path, handle = await promise);
      }
    }
    handle.refs += 1;
  } catch (err: any) {
    unlockOnFail?.[Symbol.dispose]();
    if (err.code === "ENOENT") {
      return null;
    }
    throw err;
  }
  return handle;
}

interface ReadStreamOptions {
  start: number;
  end: number;
  ref?: DiskFile;
  lock?: Disposable;
}

async function readStream(path: Path, opts: ReadStreamOptions) {
  const handle = await getHandle(path, "r", opts?.lock);
  if (!handle) return null;

  let read = fsCallbacks.read;
  if (opts?.ref) {
    const { memory, written, size } = opts.ref;
    let lastRead: number | null = null;
    read = function loop(
      fd: number,
      buf: Buffer,
      offset: 0,
      len: number,
      pos: number,
      cb: (er: Error | null, bytesRead: number, buf: Buffer) => void,
    ) {
      ASSERT(pos != null);
      ASSERT(offset === 0);
      written.until((v) => v >= Math.min(size, pos + len)).then(
        (newLength) => {
          // Try to re-use uncollected buffers in memory
          while (true) {
            const weak = memory.get(lastRead ?? pos);
            if (weak) {
              let cachedBuf = weak.deref();
              if (cachedBuf) {
                if (lastRead) {
                  cachedBuf = cachedBuf.subarray(pos - lastRead);
                }
                const { byteLength } = cachedBuf;

                if (byteLength === len && offset === 0) {
                  cb(null, len, cachedBuf);
                  return;
                }
                if (byteLength <= len) {
                  buf.set(cachedBuf, offset);
                  lastRead = null;
                } else {
                  buf.set(cachedBuf.subarray(0, len), offset);
                  lastRead = lastRead ?? pos;
                }
                offset += byteLength;
                len -= byteLength;
                pos += byteLength;
                if (len > 0) continue;
                cb(null, offset + len, buf);
                return;
              } else {
                memory.delete(pos);
              }
            }

            lastRead = null;
            break;
          }

          // Read from disk
          if (newLength > size) cb(new Error("Broken Pipe"), 0, buf);
          fsCallbacks.read(
            fd,
            buf,
            offset,
            len,
            pos,
            async (er, bytes, buf) => {
              if (!er && bytes > 0) {
                memory.set(pos - offset, new WeakRef(buf));
                finalization.register(buf, [memory, pos]);
              }
              cb(er, offset + bytes, buf);
            },
          );
        },
      );
    } as typeof fsCallbacks.read;
  }

  let closed = false;
  return fs.createReadStream(path.toString(), {
    fd: handle.fd,
    start: opts?.start ?? 0,
    end: opts?.end ?? Infinity,
    fs: {
      close: util.callbackify(async () => {
        ASSERT(!closed);
        if ((handle.refs -= 1) <= 0) {
          fds.delete(path);
          fdsCache.set(path, handle.fd);
        }
        closed = true;
        opts?.lock?.[Symbol.dispose]();
      }),
      read,
    },
  });
}

async function writeStream(
  path: Path,
  data: stream.Readable,
  file: DiskFile,
  lock: Disposable,
) {
  const handle = UNWRAP(await getHandle(path, "w+", lock));
  let closed = false;

  const { memory, written } = file;
  const writer = fs.createWriteStream(path.toString(), {
    start: 0,
    fd: handle.fd,
    fs: {
      close: util.callbackify(async () => {
        ASSERT(!closed);
        if ((handle.refs -= 1) <= 0) {
          fds.delete(path);
          fdsCache.set(path, handle.fd);
        }
        closed = true;
        lock[Symbol.dispose]();
        writeDiskCache();
      }),
      write(
        fd: number,
        data: Buffer,
        off: 0,
        size: number,
        pos: number | undefined,
        cb: (er: Error | null, bytesWritten: number, buffer: Buffer) => void,
      ) {
        ASSERT(size === data.byteLength);
        ASSERT(pos != null);
        fsCallbacks.write(
          fd,
          data,
          off,
          size,
          pos,
          (er, bytes, buf) => {
            if (!er && bytes) {
              memory.set(pos, new WeakRef(buf));
              finalization.register(buf, [memory, pos]);
              written.value += bytes;
            }
            cb(er, bytes, buf);
          },
        );
      },
    },
  });
  data.pipe(writer);

  return writer;
}

import * as util from "node:util";
import * as fsCallbacks from "node:fs";
import * as fs from "#sitegen/fs";
import * as async from "lib/async.ts";
import * as error from "lib/error.ts";
import * as stream from "node:stream";
import * as crypto from "node:crypto";
import * as http from "node:http";
import * as https from "node:https";
import * as paths from "./paths.ts";
import * as log from "lib/log.ts";
import { MediaFile } from "./models/MediaFile.ts";
import type { ReadableStream } from "node:stream/web";
import { Lru } from "lib/Lru.ts";
import { Path } from "#sitegen/path";
import { ASSERT, UNWRAP } from "lib/assert.ts";
