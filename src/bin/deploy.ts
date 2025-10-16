export async function main() {
  await rsync.spawn({
    cwd: Path.resolve(import.meta.dirname).parent!.toString(),
    args: [
      "-a",
      "--progress",
      "clo@zenith:/mnt/storage1/clover/Documents/Config/paperclover/cache.sqlite",
      ".clover/",
    ],
    progress: progress.start("download file cache"),
  });
  await rsync.spawn({
    cwd: Path.resolve(import.meta.dirname).parent!.toString(),
    args: [
      "-a",
      "--progress",
      "clo@paperclover.net:~/paperclover.net/.clover/questions.sqlite",
      ".clover/",
    ],
    progress: progress.start("download questions state"),
  });

  // cannot call incr.restore until database calls are
  // considered in the watch graph.
  // await incr.restore()
  await incr.compile(generate);

  await rsync.spawn({
    cwd: Path.resolve(import.meta.dirname).parent!.parent!.toString(),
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

import * as incr from "../../framework/incremental.ts";
import { generate } from "../../framework/generate.ts";
import * as progress from "lib/progress.ts";
import * as subprocess from "lib/subprocess.ts";
import * as rsync from "../file-viewer/rsync.ts";
import { Path } from "#sitegen/path";
