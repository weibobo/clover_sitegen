// The file scanner incrementally updates an sqlite database with file
// stats. Additionally, it runs "processors" on files, which precompute
// expensive data such as running `ffprobe` on all media to get the
// duration.
//
// Processors are also used to derive compressed and optimized assets,
// which is how automatic JXL / AV1 encoding is done. Derived files are
// uploaded to the clover NAS to be pulled by VPS instances for hosting.
//
// This is the third iteration of the scanner, hence its name "scan3";
// Remember that any software you want to be maintainable and high
// quality cannot be written with AI.
const sotToken = process.env.CLOVER_SOT_KEY;

export async function main() {
  const start = performance.now();
  using _ = log.startWidget({
    format: (now) =>
      `paper clover's scan3 [${((now - start) / 1000).toFixed(1)}s]`,
  });

  const promises = new async.PromiseAggregator();

  const walkQueue = new queue.PriorityQueue(10);

  const dirsNode = progress.start("Walk Tree", { estimate: 1 });
  dirsNode.passive = true;
  const fileNode = progress.start("Process File", { estimate: 0 });
  fileNode.sortChildren = (a, b) => {
    const ac = a.children.length > 0 ? 1 : 0;
    const bc = b.children.length > 0 ? 1 : 0;
    if (ac !== bc) return bc - ac;
    return a.text.localeCompare(b.text);
  };

  // Read a directory or file stat and queue up changed files.
  const scanDirectory = walkQueue.wrap(
    async (path: Path) => {
      const publicPath = toPublicPath(path);
      using node = dirsNode.start(publicPath + " - stat");
      using _ = ts.defer(() => dirsNode.inc());

      const stat = await path.stat();

      const mediaFile = MediaFile.getByPath(publicPath);

      if (stat.isDirectory()) {
        node.text = publicPath + " - reading";
        const items = (await path.readDir())
          .filter((child) => !skipBasename(child.base))
          .map((child) => (promises.push(scanDirectory(child)), child.base));
        dirsNode.estimate += items.length;

        for (const child of mediaFile?.getChildren() ?? []) {
          if (items.includes(child.basename)) continue;
          const recursive = child.kind === MediaFileKind.directory
            ? [child, ...child.getRecursiveFileChildren()]
            : [child];
          for (const deletion of recursive) deletion.delete();
        }

        return;
      }

      if (
        !mediaFile || // All processes must be performed if there is no file.
        // Rerun all processors if it changed
        stat.size !== mediaFile.size ||
        stat.mtime.getTime() !== mediaFile.date.getTime()
      ) {
        promises.push(updateMetadata({ path, publicPath, stat, mediaFile }));
      } else {
        // If the scanners changed, it may mean more processes should be run.
        await queueProcessors({
          path,
          stat,
          mediaFile,
          node: fileNode.start(publicPath.slice(1)),
        });
      }
    },
  );
  const updateMetadata = queue.wrap(
    async ({ path, publicPath, stat, mediaFile }: UpdateMetadataArgs) => {
      using errorHandler = new DisposableStack();
      const label = publicPath.slice(1);
      const node = errorHandler.use(fileNode.start(label));

      await scrubLocationMetadata(path, stat, node);

      node.text = `${label} - hashing`;
      const hash = await new Promise<string>((resolve, reject) => {
        const reader = fs.createReadStream(path.toString());
        reader.on("error", reject);

        const hasher = crypto.createHash("sha1").setEncoding("hex");
        hasher.on("error", reject);
        hasher.on("readable", () => resolve(hasher.read()));

        reader.pipe(hasher);
      });
      let date = stat.mtime;
      if (
        mediaFile &&
        mediaFile.date.getTime() < stat.mtime.getTime() &&
        Date.now() - stat.mtime.getTime() < monthMilliseconds
      ) {
        date = mediaFile.date;
        console.warn(
          `M-time on ${publicPath} was likely corrupted. ${
            formatDate(
              mediaFile.date,
            )
          } -> ${formatDate(stat.mtime)}`,
        );
      }
      mediaFile = MediaFile.createFile({
        path: publicPath,
        date,
        hash,
        size: stat.size,
        duration: mediaFile?.duration ?? 0,
        dimensions: mediaFile?.dimensions ?? "",
        contents: mediaFile?.contents ?? "",
      });
      const parent = mediaFile.getParent();
      if (parent) parent.setProcessed(0);

      node.text = `${label}`;
      await queueProcessors({
        path,
        stat,
        mediaFile,
        node,
      });
      errorHandler.move();
    },
    () => ({ priority: -1 }),
  );
  const queueFileProcessor = queue.wrap(async function ({
    path,
    stat,
    mediaFile,
    processor,
    index,
    after,
    fileNode: innerNode,
  }: ProcessJob) {
    using node = innerNode.start(processor.name);
    await processor.run({
      path,
      stat,
      mediaFile,
      node,
    });
    fileNode.value += 1;
    mediaFile.setProcessed(mediaFile.processed | (1 << (16 + index)));
    for (const dependantJob of after) {
      ASSERT(
        dependantJob.needs > 0,
        `dependantJob.needs > 0, ${dependantJob.needs}`,
      );
      dependantJob.needs -= 1;
      if (dependantJob.needs == 0) {
        promises.push(queueFileProcessor(dependantJob));
      }
    }
  }, (job) => ({ cores: job.processor.cores ?? 0 }));

  function decodeProcessors(input: string) {
    return input
      .split(";")
      .filter(Boolean)
      .map(([a, b, c]) => ({
        id: a,
        hash: (UNWRAP(b).charCodeAt(0) << 8) + UNWRAP(c).charCodeAt(0),
      }));
  }

  async function queueProcessors({
    path,
    stat,
    mediaFile,
    node,
  }: Omit<ProcessFileArgs, "spin">) {
    using errorHandler = new DisposableStack();
    errorHandler.use(node);

    node.showEstimate = false;
    node.passive = true;

    const ext = mediaFile.extensionNonEmpty.toLowerCase();
    let possible = processors.filter((p) =>
      p.include ? p.include.has(ext) : !p.exclude?.has(ext)
    );
    if (possible.length === 0) return;
    ASSERT(possible.length < 16, "too many bits");

    const hash = possible.reduce((a, b) => a ^ b.hash, 0) | 1;
    ASSERT(hash <= 0xffff, `${hash.toString(16)} has no bits above 16 set`);
    let processed = mediaFile.processed;

    // If the hash has changed, migrate the bitfield over.
    // This also runs when the processor hash is in it's initial 0 state.
    let order: ReturnType<typeof decodeProcessors>;
    try {
      order = decodeProcessors(mediaFile.processors);
    } catch {
      // this function sucks and this system sucks i hate it.
      order = [];
    }
    if ((processed & 0xffff) !== hash) {
      const previous = order.filter(
        (_, i) => (processed & (1 << (16 + i))) !== 0,
      );
      processed = hash;
      for (const { id, hash } of previous) {
        const p = processors.find((p) => p.id === id);
        if (!p) continue;
        const index = possible.indexOf(p);
        if (index !== -1 && p.hash === hash) processed |= 1 << (16 + index);
      }
      mediaFile.setProcessors(
        processed,
        possible
          .map((p) => p.id + String.fromCharCode(p.hash >> 8, p.hash & 0xff))
          .join(";"),
      );
    } else {
      possible = order.map(({ id }) =>
        UNWRAP(possible.find((p) => p.id === id))
      );
    }

    // Queue needed processors.
    const jobs: ProcessJob[] = [];
    for (let i = 0, { length } = possible; i < length; i += 1) {
      if ((processed & (1 << (16 + i))) === 0) {
        const processor = UNWRAP(possible[i]);
        const job: ProcessJob = {
          path,
          stat,
          mediaFile,
          processor,
          index: i,
          after: [],
          needs: processor.depends.length,
          fileNode: node,
        };
        jobs.push(job);
        if (job.needs === 0) promises.push(queueFileProcessor(job));
      }
    }
    node.estimate = jobs.length;
    fileNode.estimate += jobs.length;
    for (const job of jobs) {
      for (const dependId of job.processor.depends) {
        const dependJob = jobs.find((j) => j.processor.id === dependId);
        if (dependJob) {
          dependJob.after.push(job);
        } else {
          ASSERT(job.needs > 0, `job.needs !== 0, ${job.needs}`);
          job.needs -= 1;
          if (job.needs === 0) promises.push(queueFileProcessor(job));
        }
      }
    }
    if (node.estimate > 0) {
      errorHandler.move();

      const parent = mediaFile.getParent();
      if (parent) parent.setProcessed(0);
    }
  }

  // Add the root & recursively iterate!
  const rootPath = Path.resolve(root);
  if (!rootPath.ifExistsSync()) {
    throw new Error(`file store ${rootPath} is not mounted`);
  }
  promises.push(scanDirectory(rootPath));

  await promises.all();
  fileNode.end();
  dirsNode.end();

  // Update directory metadata
  using dirMetaNode = progress.start("update directory metadata");
  const dirs = MediaFile.getDirectoriesToReindex()
    .sort((a, b) => b.path.length - a.path.length);

  for (const dir of dirs) {
    using _ = dirMetaNode.start(dir.path);
    const children = dir.getChildren();

    // readme.txt
    const readmeContent = children.find((x) =>
      x.basename === "readme.txt"
    )?.contents ?? "";

    // dirsort
    let dirsort: string[] | null = null;
    const dirSortRaw =
      children.find((x) => x.basename === ".dirsort")?.contents ?? "";
    if (dirSortRaw) {
      dirsort = dirSortRaw
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);
    }

    // Permissions
    if (children.some((x) => x.basename === ".friends")) {
      FilePermissions.setPermissions(dir.path, 1);
    } else {
      FilePermissions.setPermissions(dir.path, 0);
    }

    // Recursive stats.
    let totalSize = 0;
    let newestDate = new Date(0);
    let allHashes = "";
    for (const child of children) {
      totalSize += child.size;
      allHashes += child.hash;

      if (child.basename !== "/readme.txt" && child.date > newestDate) {
        newestDate = child.date;
      }
    }

    // Project Date
    const dateFile = children.find((x) => x.basename === ".date");
    if (dateFile) {
      const date = new Date(dateFile.contents);
      newestDate = date;
      dir.setProcessors(
        0,
        JSON.stringify({ hideChildrenDates: true }),
      );
    } else {
      dir.setProcessors(0, "");
    }

    const dirHash = crypto
      .createHash("sha1")
      .update(dir.path + allHashes)
      .digest("hex");

    MediaFile.markDirectoryProcessed({
      id: dir.id,
      timestamp: newestDate,
      contents: readmeContent,
      size: totalSize,
      hash: dirHash,
      dirsort,
    });
  }
  dirMetaNode.end();

  // Sync to remote
  if (
    ((await derived.workDir.ifExistsSync()?.readDir())?.length ?? 0) > 0
  ) {
    await rsync.spawn({
      args: [
        "--links",
        "--recursive",
        "--times",
        "--partial",
        "--progress",
        // "--remove-source-files",
        "--delay-updates",
        "--exclude=tmp.*",
        derived.workDir.toString() + "/",
        "clo@zenith:/mnt/storage1/clover/Documents/Config/paperclover/derived/",
      ],
      progress: progress.start("upload derived assets"),
      cwd: process.cwd(),
    });

    await fs.removeEmptyDirectories(derived.workDir.toString());
  } else {
    console.info("No new derived assets");
  }

  MediaFile.db.prepare("VACUUM").run();
  MediaFile.db.reload();

  await rsync.spawn({
    args: [
      MediaFile.db.file,
      "clo@zenith:/mnt/storage1/clover/Documents/Config/paperclover/cache.sqlite",
    ],
    progress: progress.start("Uploading database (source of truth)"),
    cwd: process.cwd(),
  });
  await rsync.spawn({
    args: [
      MediaFile.db.file,
      "clo@paperclover.net:paperclover.net/.clover/cache.sqlite",
    ],
    progress: progress.start("Uploading database (web node)"),
  });
  if (sotToken) {
    const res = await fetch("https://db.paperclover.net/reload", {
      method: "POST",
      headers: {
        Authorization: sotToken,
      },
    });
    if (!res.ok) {
      console.warn(
        `Failed to reload remote database ${res.status} ${res.statusText}`,
      );
    }
  } else console.warn("Missing SOT token");

  console.info(
    "Updated file viewer index in \x1b[1m" +
      ((performance.now() - start) / 1000).toFixed(1) +
      "s\x1b[0m",
  );

  const { duration, count } = MediaFile.db
    .prepare<[], { count: number; duration: number }>(`
      select
        count(*) as count,
        sum(duration) as duration
      from media_files
    `)
    .getNonNull();
  const { derivedSize, derivedCount } = MediaFile.db
    .prepare<[], { derivedCount: number; derivedSize: number }>(`
      select
        count(*) as derivedCount,
        sum(size) as derivedSize
      from derived_files
    `)
    .getNonNull();
  const canonicalSize = UNWRAP(MediaFile.getByPath("/")).size;

  console.info();
  console.info(
    "Global Stats:\n" +
      `- File Count:     \x1b[1m${count}\x1b[0m\n` +
      `- Derived Count:  \x1b[1m${derivedCount}\x1b[0m\n` +
      `- Media Duration: \x1b[1m${formatDurationLong(duration)}\x1b[0m\n` +
      `- Canonical Size: \x1b[1m${formatSize(canonicalSize)}\x1b[0m\n` +
      `- Derived Size:   \x1b[1m${formatSize(derivedSize)}\x1b[0m\n`,
  );
}

interface Process {
  name: string;
  cores?: number;
  enable?: boolean;
  include?: Set<string>;
  exclude?: Set<string>;
  depends?: string[];
  version?: number;
  /* Perform an action. */
  run(args: ProcessFileArgs): Promise<void>;
}

const ffprobeBin = testProgram("ffprobe", "--help");
const ffmpegBin = testProgram("ffmpeg", "--help");

const ffmpegOptions = ["-hide_banner", "-loglevel", "warning"];

// NOTE: Never re-order the processors. Add new ones at the end.
const procDuration: Process = {
  name: "calculate duration",
  enable: ffprobeBin !== null,
  include: rules.extsDuration,
  cores: 1,
  async run({ path, mediaFile }) {
    const { stdout } = await subprocess.exec(ffprobeBin!, [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      path.toString(),
    ]);

    const duration = parseFloat(stdout.trim());
    if (Number.isNaN(duration)) {
      throw new Error("Could not extract duration from " + stdout);
    }
    mediaFile.setDuration(Math.ceil(duration));
  },
};

const procDimensions: Process = {
  name: "calculate dimensions",
  enable: ffprobeBin != null,
  include: rules.extsDimensions,
  cores: 1,
  async run({ path, mediaFile }) {
    const { ext } = path;

    let dimensions;

    if (ext === ".svg") {
      // Parse out of text data
      const content = await path.read("utf-8");
      const widthMatch = content.match(/width="(\d+)"/);
      const heightMatch = content.match(/height="(\d+)"/);

      if (widthMatch && heightMatch) {
        dimensions = `${widthMatch[1]}x${heightMatch[1]}`;
      }
    } else {
      // Use ffprobe to observe streams
      const { stdout } = await subprocess.exec("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height",
        "-of",
        "csv=s=x:p=0",
        path.toString(),
      ]);
      if (stdout.includes("x")) {
        dimensions = stdout.trim();
      }
    }

    mediaFile.setDimensions(dimensions ?? "");
  },
};

const procLoadTextContents: Process = {
  name: "load text content",
  include: rules.extsReadContents,
  cores: 1,
  version: 2,
  async run({ path, mediaFile, stat }) {
    if (stat.size > 1_000_000) return;
    const text = await path.read("utf-8");
    mediaFile.setContents(text);
  },
};

const procHighlightCode: Process = {
  name: "highlight source code",
  include: new Set(rules.extsCode.keys()),
  cores: 1,
  version: 2,
  async run({ path, mediaFile, stat }) {
    const language = UNWRAP(
      rules.extsCode.get(path.ext.toLowerCase()),
    );
    // An issue is that .ts is an overloaded extension, shared between
    // 'transport stream' and 'typescript'.
    //
    // Filter used here is:
    // - more than 1mb
    // - invalid UTF-8
    if (stat.size > 1_000_000) return;
    let code;
    const buf = await path.read();
    try {
      code = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    } catch (error) {
      mediaFile.setContents("");
      return;
    }
    const content = await highlight.highlightCode(code, language);
    mediaFile.setContents(content);
  },
};

const procImageSubsets: Process = {
  name: "encode image subsets",
  include: rules.extsImage,
  depends: [procDimensions.name],
  version: 2,
  async run({ path, mediaFile, node }) {
    const { width, height } = UNWRAP(mediaFile.parseDimensions());
    const targetSizes = transcodeRules.imageSizes.filter((w) => w < width);
    const baseStatus = node.text;

    using stack = new DisposableStack();
    for (const size of targetSizes) {
      const { w, h } = resizeDimensions(width, height, size);
      for (const { ext, args } of transcodeRules.imagePresets) {
        node.text = baseStatus + ` (${w}x${h}, ${ext.slice(1).toUpperCase()})`;

        stack.use(
          await derived.produce({
            mediaFile,
            node,
            cores: 2,
            subkey: `${size}${ext}`,
            async producer(dir) {
              await subprocess.exec(ffmpegBin!, [
                ...ffmpegOptions,
                "-i",
                path.toString(),
                "-vf",
                `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`,
                ...args,
                dir.join(`${size}${ext}`).toString(),
              ]);
            },
          }),
        );
      }
    }

    stack.move();
  },
};

const videoArgsCache = new async.OnceMap(transcodeRules.getVideoInputArgs);

const qualityMap: Record<string, string> = {
  u: "ultra-high",
  h: "high",
  m: "medium",
  l: "low",
  d: "data-saving",
};
const procVideos = transcodeRules.videoFormats.map<Process>((preset) => ({
  name: `encode av1 ${UNWRAP(qualityMap[UNWRAP(preset.id[1])])}`,
  include: rules.extsVideo,
  enable: ffmpegBin != null,
  depends: [procDuration.name, procDimensions.name],
  async run({ path, mediaFile, node }) {
    if ((mediaFile.duration ?? 0) < 5) return;
    if (!mediaFile.dimensions) return;

    if (mediaFile.path === "/2021/top-10000-bread/output.mp4") return;

    await derived.produce({
      mediaFile,
      node,
      cores: 4,
      subkey: `av1-${preset.id}`,
      async producer(dir) {
        const input = await videoArgsCache.getOrRun(path);
        const args = transcodeRules.getAv1VideoArgs(
          preset,
          UNWRAP(input.video, "frick on " + path + JSON.stringify(input)),
          dir,
        );

        await ffmpeg.spawn({
          ffmpeg: ffmpegBin!,
          progress: node,
          args,
          cwd: dir,
        });
      },
    });
  },
}));
const procVideoAudios = transcodeRules.audioFormats.map<Process>((preset) => ({
  name: `encode opus ${UNWRAP(qualityMap[UNWRAP(preset.id)])}`,
  include: rules.extsVideo,
  enable: ffmpegBin != null,
  depends: [procDuration.name, procDimensions.name],
  version: 2,
  async run({ path, mediaFile, node }) {
    if ((mediaFile.duration ?? 0) < 5) return;
    if (!mediaFile.dimensions) return;
    if (mediaFile.path === "/2021/top-10000-bread/output.mp4") return;
    await derived.produce({
      mediaFile,
      node,
      cores: 4,
      subkey: `opus-${preset.id}`,
      async producer(dir) {
        const input = await videoArgsCache.getOrRun(path);
        ASSERT(input.video);
        if (!input.audio) return;
        const args = transcodeRules.getOpusAudioArgs(preset, input.audio, dir);

        await ffmpeg.spawn({
          ffmpeg: ffmpegBin!,
          progress: node,
          args,
          cwd: dir,
        });
      },
    });
  },
}));
const procDash: Process = {
  name: `encode mpeg-dash`,
  include: rules.extsVideo,
  enable: ffmpegBin != null,
  depends: [...procVideos, ...procVideoAudios].map((x) => x.name),
  version: 4,
  async run({ path, mediaFile, node }) {
    if ((mediaFile.duration ?? 0) < 5) return;
    if (!mediaFile.dimensions) return;

    if (mediaFile.path === "/2021/top-10000-bread/output.mp4") return;
    await derived.produce({
      mediaFile,
      node,
      cores: 1,
      subkey: `dash-av1`,
      async producer(dir) {
        const input = await videoArgsCache.getOrRun(path);
        const videos = transcodeRules.videoFormats.map(
          (preset) =>
            UNWRAP(dir.parent).join(
              `av1-${preset.id}`,
              transcodeRules.av1FileName,
            ),
        );
        const audios = input.audio
          ? transcodeRules.audioFormats.map(
            (preset) =>
              UNWRAP(dir.parent).join(
                `opus-${preset.id}`,
                transcodeRules.opusFileName,
              ),
          )
          : [];
        const args = transcodeRules.getMpegDashArgs(
          videos,
          audios,
          dir,
        );

        await dir.join("d").makeDir();

        await ffmpeg.spawn({
          ffmpeg: ffmpegBin!,
          progress: node,
          args,
          cwd: dir,
        });
      },
    });
  },
};
const procH264Hls: Process = {
  name: `encode h.264 hls`,
  include: rules.extsVideo,
  enable: ffmpegBin != null,
  depends: [procDuration.name, procDimensions.name],
  async run({ path, mediaFile, node }) {
    if ((mediaFile.duration ?? 0) < 5) return;
    if (!mediaFile.dimensions) return;

    await derived.produce({
      mediaFile,
      node,
      cores: 8,
      subkey: `hls`,
      async producer(dir) {
        const input = await videoArgsCache.getOrRun(path);
        const args = transcodeRules.getH264HlsArgs(input, dir);

        await ffmpeg.spawn({
          ffmpeg: ffmpegBin!,
          progress: node,
          args,
          cwd: dir,
        });
      },
    });
  },
};

const procCompression = [
  { name: "gzip", fn: () => zlib.createGzip({ level: 9 }) },
  { name: "zstd", fn: () => zlib.createZstdCompress() },
].map<Process>(
  ({ name, fn }) => ({
    name: `compress ${name}`,
    exclude: rules.extsPreCompressed,
    async run({ path, mediaFile, node }) {
      await derived.produce({
        mediaFile,
        node,
        cores: 1,
        subkey: name,
        async producer(dir) {
          await stream.promises.pipeline(
            fs.createReadStream(path.toString()),
            fn(),
            fs.createWriteStream(dir.join(name).toString()),
          );
        },
      });
    },
  }),
);

const processors = [
  procDimensions,
  procDuration,
  procLoadTextContents,
  procHighlightCode,
  procImageSubsets,
  ...procVideos,
  ...procVideoAudios,
  procDash,
  ...procCompression,
  procH264Hls,
].map((process, id, all) => {
  const strIndex = (id: number) => String.fromCharCode("a".charCodeAt(0) + id);
  return {
    ...(process as Process),
    id: strIndex(id),
    // Create a unique key.
    hash: new Uint16Array(
      crypto
        .createHash("sha1")
        .update(
          process.run.toString() +
            (process.version ? String(process.version) : ""),
        )
        .digest().buffer,
    ).reduce((a, b) => a ^ b),
    depends: (process.depends ?? []).map((depend) => {
      const index = all.findIndex((p) => p.name === depend);
      if (index === -1) throw new Error(`Cannot find depend '${depend}'`);
      if (index === id) throw new Error(`Cannot depend on self: '${depend}'`);
      return strIndex(index);
    }),
  };
});

function resizeDimensions(w: number, h: number, desiredWidth: number) {
  ASSERT(desiredWidth < w, `${desiredWidth} < ${w}`);
  return { w: desiredWidth, h: Math.floor((h / w) * desiredWidth) };
}

interface UpdateMetadataArgs {
  path: Path;
  publicPath: string;
  stat: fs.Stats;
  mediaFile: MediaFile | null;
}

interface ProcessFileArgs {
  path: Path;
  stat: fs.Stats;
  mediaFile: MediaFile;
  node: progress.Node;
}

interface ProcessJob {
  path: Path;
  stat: fs.Stats;
  mediaFile: MediaFile;
  processor: (typeof processors)[0];
  index: number;
  after: ProcessJob[];
  needs: number;
  fileNode: progress.Node;
}

function skipBasename(basename: string): boolean {
  // dot files must be incrementally tracked
  if (basename === ".dirsort") return false;
  if (basename === ".friends") return false;
  if (basename === ".date") return false;

  return (
    basename.startsWith(".") ||
    // basename.startsWith("._") ||
    // basename.startsWith(".tmp") ||
    // basename === ".DS_Store" ||
    basename.toLowerCase() === "thumbs.db" ||
    basename.toLowerCase() === "desktop.ini"
  );
}

function toPublicPath(diskPath: Path) {
  if (diskPath.toString() === root) return "/";
  return "/" + path.relative(root, diskPath.toString()).replaceAll("\\", "/");
}

function testProgram(name: string, helpArgument: string) {
  try {
    child_process.spawnSync(name, [helpArgument]);
    return name;
  } catch (err) {
    console.warn(`Missing or corrupt executable '${name}'`);
  }
  return null;
}

// Helper function to check and remove location metadata
async function scrubLocationMetadata(
  path: Path,
  stats: fs.Stats,
  progress: progress.Ref,
): Promise<boolean> {
  using _ = progress.start("scrub exif metadata");
  const ext = path.ext.toLowerCase();
  if (!rules.extsScrubExif.has(ext)) return false;

  let hasLocation = false;
  let args: string[] = [];

  // Check for location metadata based on file type
  const tempOutput = UNWRAP(path.parent).join(`.tmp.${path.base}`);
  switch (ext) {
    case ".jpg":
    case ".jpeg":
    case ".png":
      const { stdout: gpsCheck } = await subprocess.exec("exiftool", [
        "-gps:all",
        path.toString(),
      ]);
      hasLocation = gpsCheck.trim().length > 0;
      args = ["-gps:all=", path.toString(), "-o", tempOutput.toString()];
      break;
    case ".mov":
    case ".mp4":
      const { stdout: videoCheck } = await subprocess.exec("exiftool", [
        "-ee",
        "-G3",
        "-s",
        path.toString(),
      ]);
      hasLocation = videoCheck.includes("GPS") ||
        videoCheck.includes("Location");
      args = [
        "-gps:all=",
        "-xmp:all=",
        path.toString(),
        "-o",
        tempOutput.toString(),
      ];
      break;
    case ".m4a":
      const { stdout: m4aCheck } = await subprocess.exec("exiftool", [
        "-ee",
        "-G3",
        "-s",
        path.toString(),
      ]);
      hasLocation = m4aCheck.includes("GPS") ||
        m4aCheck.includes("Location") ||
        m4aCheck.includes("Filename") ||
        m4aCheck.includes("Title");

      if (hasLocation) {
        args = [
          "-gps:all=",
          "-location:all=",
          "-filename:all=",
          "-title=",
          "-m4a:all=",
          path.toString(),
          "-o",
          tempOutput.toString(),
        ];
      }
      break;
  }

  const accessTime = stats.atime;
  const modTime = stats.mtime;

  let backup: Path | null = null;
  try {
    if (hasLocation) {
      // Prepare a backup
      const tmp = UNWRAP(path.parent).join(`.tmp.backup.${path.base}`);
      await fsp.copyFile(path.toString(), tmp.toString());
      await fsp.utimes(tmp.toString(), accessTime, modTime);
      backup = tmp;

      // Remove metadata
      await subprocess.exec("exiftool", args);
      if (!tempOutput.ifExistsSync()) {
        throw new Error(`Failed to create output file: ${tempOutput}`);
      }

      // Restore original timestamps
      await fsp.rename(tempOutput.toString(), path.toString());
      await fsp.utimes(path.toString(), accessTime, modTime);

      // Backup is no longer needed
      await fsp.unlink(backup.toString());

      console.info(
        `Scrubbed location metadata in ${path.relative(Path.resolve(root))}`,
      );
      return true;
    }
  } catch (error) {
    if (backup) {
      await fsp.rename(backup.toString(), path.toString());
    }
    if (fs.existsSync(tempOutput.toString())) {
      await fsp.unlink(tempOutput.toString());
    }
    throw error;
  }

  return false;
}

const monthMilliseconds = 30 * 24 * 60 * 60 * 1000;

import * as async from "lib/async.ts";
import * as fs from "#sitegen/fs";
import * as subprocess from "lib/subprocess.ts";
import { Path } from "#sitegen/path";
import * as queue from "../../../lib/queue.ts";
import * as log from "../../../lib/log.ts";
import * as progress from "../../../lib/log/progress.ts";
import * as ts from "../../../lib/ts.ts";

import * as child_process from "node:child_process";
import * as crypto from "node:crypto";
import * as fsp from "node:fs/promises";
import * as path from "node:path";
import * as stream from "node:stream";
import * as zlib from "node:zlib";

import { MediaFile, MediaFileKind } from "@/file-viewer/models/MediaFile.ts";
import { FilePermissions } from "@/file-viewer/models/FilePermissions.ts";
import {
  formatDate,
  formatDurationLong,
  formatSize,
} from "@/file-viewer/format.ts";
import * as rules from "@/file-viewer/rules.ts";
import * as highlight from "@/file-viewer/highlight.ts";
import * as ffmpeg from "lib/subprocess/ffmpeg.ts";
import * as rsync from "@/file-viewer/rsync.ts";
import * as derived from "@/file-viewer/models/derived.ts";
import * as transcodeRules from "@/file-viewer/transcode-rules.ts";

import { rawFileRoot as root } from "../paths.ts";
import { ASSERT, UNWRAP } from "lib/assert.ts";
