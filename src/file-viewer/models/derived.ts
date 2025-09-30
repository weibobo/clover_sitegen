// Uncompressed files are read directly from the media store root. Derivied
// assets like compressed files, optimized images, and streamable video are
// stored in the `derived` folder. After scanning, the derived assets are
// uploaded into the store (storage1/clofi-derived dataset on NAS). Since
// multiple files can share the same hash, the number of references is
// tracked, and the derived content is only produced once. This means if a
// file is deleted, it should only decrement a reference count; deleting it
// once all references are removed.

const db = getDb("cache.sqlite");
db.table(
  "asset_refs",
  /* SQL */ `
    create table if not exists derived_roots (
      id integer primary key autoincrement,
      date integer not null, -- milliseconds
      key text not null unique
    );
    create table if not exists derived_files (
      id integer primary key autoincrement,
      file text not null,
      root integer not null,
      size integer not null, -- bytes
      hash text not null, -- sha1
      foreign key(root) references derived_roots(id) on delete cascade
    );
    create table if not exists derived_refs (
      id integer primary key autoincrement,
      file integer not null,
      root integer not null,
      foreign key(root) references derived_roots(id) on delete cascade,
      foreign key(file) references media_files(id) on delete cascade,
      unique(file, root) on conflict replace
    );
    create index derived_roots_key on derived_roots(key);
    create index derived_files_root on derived_files(root);
    create index derived_refs_file on derived_refs(file);
    create index derived_refs_root on derived_refs(root);
  `,
);

export const workDir = Path.resolve(".clover/derived");

let ongoing = new Map<string, Promise<number>>();

/** produce a derived  */
export async function produce(
  { mediaFile: file, node, subkey, cores, producer }: {
    mediaFile: MediaFile;
    node: progress.Node;
    subkey: string;
    cores: number;
    producer: (root: Path) => Promise<void>;
  },
) {
  const key = `${file.hash}/${subkey}`;
  const current = ongoing.get(key);
  let root: number | null = null;
  if (current) {
    root = await current;
  } else {brk: {
      root = getRootQuery.get({ key })?.id ?? null;
      if (root) break brk;
      const { promise, resolve, reject } = Promise.withResolvers<number>();
      ongoing.set(key, promise);
      try {
        const tmp = workDir.join(key);
        node.hidden = true;
        const filesWithStats = await queue.run({
          cores,
          async run() {
            node.hidden = false;
            await tmp.delete({ recursive: true, force: true });
            await tmp.makeOrEmptyDir();
            await producer(tmp);
            const sha1queue = new queue.PriorityQueue(cores);
            return await Promise.all(
              (await tmp.readDir({ recursive: true }))
                .filter((path) => !path.base.startsWith("tmp."))
                .map(async (path) =>
                  sha1queue.run({
                    async run() {
                      using _ = node.start("hash " + path.relative(tmp));
                      const stats = await path.stat();
                      if (stats.isDirectory()) {
                        return [path, stats.size, null] as const;
                      }
                      const hash = await new Promise<string>(
                        (resolve, reject) => {
                          const reader = fs.createReadStream(path.toString());
                          reader.on("error", reject);

                          const hasher = crypto.createHash("sha1").setEncoding(
                            "hex",
                          );
                          hasher.on("error", reject);
                          hasher.on("readable", () => resolve(hasher.read()));

                          reader.pipe(hasher);
                        },
                      );
                      return [path, stats.size, hash] as const;
                    },
                  })
                ),
            );
          },
        });
        db.node.exec("BEGIN");
        try {
          root = insertRootQuery.getNonNull({ key, date: Date.now() }).id;
          for (const [path, size, hash] of filesWithStats) {
            if (hash === null) continue;
            insertFileQuery.run({
              root,
              file: path.relative(tmp),
              size,
              hash,
            });
          }
        } catch (e) {
          db.node.exec("ROLLBACK");
          throw e;
        }
        db.node.exec("COMMIT");
        resolve(root);
      } catch (e) {
        if (root) deleteRootQuery.run({ root });
        reject(e);
        throw e;
      } finally {
        ongoing.delete(key);
      }
    }}
  ASSERT(root != null);
  insertRefQuery.run({ root, file: file.id });
  return {
    [Symbol.dispose]: () => {
      deleteRefQuery.run({ root, file: file.id });
    },
  };
}

const getDerivedAssetQuery = db.prepare<
  [number, string],
  { size: number; key: string; hash: string; date: number }
>(/* SQL */ `
  select df.size, df.hash, rt.date, rt.key
  from derived_refs dr
  join derived_files df on df.root = dr.root
  join derived_roots rt on df.root = rt.id
  where dr.file = ? and df.file = ?
`);

export function get(file: MediaFile, subPath: string) {
  const row = getDerivedAssetQuery.get(file.id, subPath) ?? null;
  if (row) {
    return {
      path: row.key + "/" + subPath,
      size: row.size,
      hash: row.hash,
      date: new Date(row.date),
    };
  }
  return null;
}

const insertRootQuery = db.prepare<
  [{ key: string; date: number }],
  { id: number }
>(
  /* SQL */ `insert into derived_roots (key, date) values ($key, $date) returning id;`,
);

const getRootQuery = db.prepare<[{ key: string }], { id: number }>(/* SQL */ `
  select id from derived_roots where key = $key;
`);

const insertFileQuery = db.prepare<
  [{ file: string; root: number; size: number; hash: string }]
>(/* SQL */ `
  insert into derived_files (file, root, size, hash) values ($file, $root, $size, $hash);
`);

const insertRefQuery = db.prepare<[{ root: number; file: number }]>(/* SQL */ `
  insert into derived_refs (file, root) values ($file, $root);
`);

const deleteRootQuery = db.prepare<[{ root: number }]>(/* SQL */ `
  delete from derived_roots where id = $root;
`);

const deleteRefQuery = db.prepare<[{ root: number; file: number }]>(/* SQL */ `
  delete from derived_refs where root = $root and file = $file;
`);

import { getDb } from "#sitegen/sqlite";
import type { MediaFile } from "./MediaFile.ts";
import { Path } from "#sitegen/path";
import * as fs from "node:fs";
import * as crypto from "node:crypto";
import * as queue from "lib/queue.ts";
import * as progress from "lib/log/progress.ts";
import { derivedFileRoot } from "../paths.ts";
