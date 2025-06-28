export function main() {
  const meows = MediaFile.db.prepare(`
    select * from media_files;
  `).as(MediaFile).array();
  console.log(meows);
}

import { MediaFile } from "@/file-viewer/models/MediaFile.ts";
