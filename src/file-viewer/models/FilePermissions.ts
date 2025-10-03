const db = getDb("cache.sqlite");

db.table(
  "permissions",
  /* SQL */ `
  create table if not exists permissions (
    prefix text primary key,
    allow integer not null
  );
`,
);
export class FilePermissions {
  prefix!: string;
  /** Currently set to 1 always */
  allow!: number;

  // -- static ops --
  static getByPrefix(filePath: string): number {
    return getByPrefixQuery.get(filePath)?.allow ?? 0;
  }

  static getExact(filePath: string): number {
    return getExactQuery.get(filePath)?.allow ?? 0;
  }

  static setPermissions(prefix: string, allow: number) {
    if (allow) {
      insertQuery.run({ prefix, allow });
    } else {
      deleteQuery.run(prefix);
    }
  }
}

const getByPrefixQuery = db.prepare<
  [prefix: string],
  Pick<FilePermissions, "allow">
>(/* SQL */ `
  select allow 
  from permissions 
  where ? glob prefix || '*'
  order by length(prefix) desc 
  limit 1;
`);
const getExactQuery = db.prepare<
  [file: string],
  Pick<FilePermissions, "allow">
>(/* SQL */ `
  select allow from permissions where ? == prefix
`);

const insertQuery = db.prepare<[{ prefix: string; allow: number }]>(/* SQL */ `
  replace into permissions(prefix, allow) values($prefix, $allow);
`);
const deleteQuery = db.prepare<[file: string]>(/* SQL */ `
  delete from permissions where prefix = ?;
`);

import { getDb } from "#sitegen/sqlite";
