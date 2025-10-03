export async function main() {
  if (!process.argv.includes("-f")) await incr.restore();
  await incr.compile(generate);

  await rsync.spawn({
    cwd: Path.resolve(import.meta.dirname).parent!.toString(),
    args: [
      "-a",
      "-r",
      "--progress",
      "--delete",
      "--exclude=node_modules",
      "--exclude=.clover",
      "package.json",
      "package-lock.json",
      ".clover/o/",
      "paperclover.net:~/paperclover.net/",
    ],
    progress: progress.start("copy site files"),
  });
  const cache = Path.resolve(".clover/cache.sqlite").ifExistsSync();
  if (cache) {
    await rsync.spawn({
      cwd: Path.resolve(import.meta.dirname).parent!.toString(),
      args: [
        "-a",
        "--progress",
        cache.toString(),
        "paperclover.net:~/paperclover.net/.clover/cache.sqlite",
      ],
      progress: progress.start("copy file viewer cache"),
    });
  }
  await subprocess.spawnAndWait({
    stdio: "inherit",
    cmd: [
      "ssh",
      "paperclover.net",
      "cd paperclover.net && " +
      "npm i &&" +
      "pm2 restart site",
    ],
  });
}

import * as incr from "../framework/incremental.ts";
import { generate } from "../framework/generate.ts";
import * as progress from "lib/log/progress.ts";
import * as subprocess from "#sitegen/subprocess";
import * as rsync from "./file-viewer/rsync.ts";
import { Path } from "#sitegen/path";
