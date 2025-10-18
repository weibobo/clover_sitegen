const unique = new Map<string, WeakRef<Path>>();
const final = new FinalizationRegistry((raw: string) => unique.delete(raw));

export class Path {
  private raw: string;

  static resolve(base: Path | string, ...more: string[]): Path {
    if (more.length === 0) {
      if (typeof base === "string") {
        return new Path(path.resolve(base));
      }
      return base;
    }
    return new Path(path.resolve(
      typeof base === "string" ? base : base.raw,
      ...more,
    ));
  }

  static createDirSync(...parts: string[]): Path;
  static createDirSync(base: Path | string, ...more: string[]): Path;
  static createDirSync(base: Path | string, ...more: string[]): Path {
    const path = Path.resolve(base, ...more);
    path.makeDirSync();
    return path;
  }

  /** For convenience, paths are deduplicated. */
  constructor(raw: string) {
    ASSERT(path.isAbsolute(raw));
    const existing = unique.get(this.raw = raw)?.deref();
    if (existing) return existing;
    unique.set(raw, new WeakRef(this));
    final.register(this, raw);
  }

  toString() {
    return this.raw;
  }

  get parent(): Path | null {
    const { raw } = this;
    const parent = path.dirname(raw);
    if (raw === parent) return null;
    return new Path(parent);
  }

  relative(from: Path | "." = ".") {
    return path.relative(from.toString(), this.raw);
  }

  get ext() {
    return path.extname(this.raw);
  }

  get base() {
    return path.basename(this.raw);
  }

  get baseWithoutExt() {
    return path.basename(this.raw, this.ext);
  }

  replaceExt(ext: string) {
    if (ext.length > 0 && ext[0] !== ".") ext = `.${ext}`;
    const { ext: previous } = this;
    return new Path(this.raw.slice(0, previous.length) + ext);
  }

  // -- filesystem --

  join(subPath: string, ...more: string[]) {
    return new Path(path.join(this.raw, subPath, ...more));
  }

  /** @deprecated ifExistsSync */
  existsSync() {
    return fs.existsSync(this.raw);
  }

  /**
   * Be aware that checking for a file's existence before performing an action
   * can always be a race condition. Prefer reading the file directly and
   * handling the ENOENT error.
   */
  ifExistsSync() {
    return fs.existsSync(this.raw) ? this : null;
  }

  async delete(o?: RmOptions) {
    await fs.rm(this.raw, o);
  }

  deleteSync(o?: RmOptions) {
    fs.rmSync(this.raw, o);
  }

  async stat() {
    return await fs.stat(this.raw);
  }

  statSync() {
    return fs.statSync(this.raw);
  }

  async makeDir() {
    return await fs.mkdir(this.raw);
  }

  makeDirSync() {
    return fs.mkdirSync(this.raw);
  }

  async makeOrEmptyDir() {
    // TODO: remove contents instead of node
    await fs.rm(this.raw, { force: true, recursive: true });
    return await fs.mkdir(this.raw);
  }

  makeOrEmptyDirSync() {
    // TODO: remove contents instead of node
    fs.rmSync(this.raw, { force: true, recursive: true });
    return fs.mkdirSync(this.raw);
  }

  readIfExistsSync(encoding?: "buffer"): Buffer | null;
  readIfExistsSync<T = unknown>(encoding: "json"): T | null;
  readIfExistsSync(encoding: "utf-8"): string | null;
  readIfExistsSync(encoding?: "utf-8" | "buffer" | "json"): unknown;
  readIfExistsSync(encoding?: "utf-8" | "buffer" | "json"): unknown {
    try {
      return this.readSync(encoding);
    } catch (err) {
      if (error.code(err) === "ENOENT") return null;
      throw err;
    }
  }

  readSync(encoding?: "buffer"): Buffer;
  readSync<T = unknown>(encoding: "json"): T;
  readSync(encoding: "utf-8"): string;
  readSync(encoding?: "utf-8" | "buffer" | "json"): unknown;
  readSync(encoding?: "utf-8" | "buffer" | "json"): unknown {
    if (encoding === "json") {
      return JSON.parse(fs.readFileSync(this.raw, "utf-8"));
    }
    return fs.readFileSync(this.raw, encoding === "buffer" ? {} : { encoding });
  }

  async readIfExists(encoding?: "buffer"): Promise<Buffer | null>;
  async readIfExists<T = unknown>(encoding: "json"): Promise<T | null>;
  async readIfExists(encoding: "utf-8"): Promise<string | null>;
  async readIfExists(
    encoding?: "utf-8" | "buffer" | "json",
  ): Promise<unknown>;
  async readIfExists(
    encoding?: "utf-8" | "buffer" | "json",
  ): Promise<unknown> {
    try {
      return await this.read(encoding);
    } catch (err) {
      if (error.code(err) === "ENOENT") return null;
      throw err;
    }
  }

  async read(encoding?: "buffer"): Promise<Buffer>;
  async read<T = unknown>(encoding: "json"): Promise<T>;
  async read(encoding: "utf-8"): Promise<string>;
  async read(encoding?: "utf-8" | "buffer" | "json"): Promise<unknown>;
  async read(encoding?: "utf-8" | "buffer" | "json"): Promise<unknown> {
    if (encoding === "json") {
      return JSON.parse(await fs.readFile(this.raw, "utf-8"));
    }
    return await fs.readFile(
      this.raw,
      encoding === "buffer" ? {} : { encoding },
    );
  }

  readDirSync(): Array<Path> {
    return fs.readdirSync(this.raw).map((sub) => this.join(sub));
  }

  async readDir(
    { recursive }: { recursive?: boolean } = {},
  ): Promise<Array<Path>> {
    return (await fs.readdir(this.raw, { recursive }))
      .map((sub) => this.join(sub));
  }

  async writeJsonFile(json: unknown) {
    await fs.writeFile(this.raw, JSON.stringify(json));
  }

  async writeMkdir(text: string) {
    await fs.writeMkdir(this.raw, text);
  }

  static sep = path.sep;

  [Symbol.for("nodejs.util.inspect.custom")](
    _: number,
    o: util.InspectOptionsStylized,
    i: typeof util.inspect,
  ) {
    return o.stylize(`Path ${i(this.raw, false, 1, false)}`, "special");
  }
}

import * as path from "node:path";
import * as fs from "./fs.ts";
import * as util from "node:util";
import * as error from "lib/error.ts";
import type { RmOptions } from "node:fs";
import { ASSERT } from "lib/assert.ts";
