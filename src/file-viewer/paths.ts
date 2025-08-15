export const nasRoot = process.platform === "win32"
  ? "\\\\zenith\\clover"
  : process.platform === "darwin"
  ? "/Volumes/clover"
  : "/media/clover";

export const rawFileRoot = process.env.CLOVER_FILE_RAW ??
  path.join(nasRoot, "Published");
export const derivedFileRoot = process.env.CLOVER_FILE_DERIVED ??
  path.join(nasRoot, "Documents/Config/paperclover/derived");

import * as path from "node:path";
