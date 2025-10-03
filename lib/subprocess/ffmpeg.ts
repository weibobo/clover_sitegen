export interface SpawnOptions {
  args: string[];
  ffmpeg?: string;
  progress: progress.Node;
  cwd?: string; // TODO: Path
}

/**
 * Spawn an instance of `ffmpeg` and bind it's live status to the given
 * `progress.Node`. Logs are routed through the progress node, and dismissed on
 * exit. `lib/log/progress.ts` will buffer and colocate the logs when running
 * parallel jobs.
 *
 *     await ffmpeg.spawn({
 *         cmd: ["-i", "hello.mov", "-c:v", "libsvtav1", "hello.mp4"],
 *         progress: progress.start("encode hello.mov"),
 *     });
 */
export async function spawn(options: SpawnOptions) {
  const { ffmpeg = "ffmpeg", args, cwd } = options;
  using node = options.progress;
  const title = node.text;
  const proc = child_process.spawn(ffmpeg, [...defaultExtraOptions, ...args], {
    stdio: ["ignore", "inherit", "pipe"],
    env: { ...process.env, SVT_LOG: "2" },
    cwd: cwd?.toString(),
  });
  const parser = new Parse();
  let running = true;
  const splitter = readline.createInterface({ input: proc.stderr });
  splitter.on("line", (line) => {
    const result = parser.onLine(line);
    if (result.kind === "ignore") {
      return;
    } else if (result.kind === "log") {
      node.log[result.level](result.message);
    } else if (result.kind === "progress") {
      if (!running) return;
      const { frame, totalFrames, fps, speed } = result;
      node.value = frame;
      node.estimate = totalFrames;
      const extras = [
        `${fps} fps`,
        speed,
        parser.hlsFile,
      ].filter(Boolean).join(", ");
      node.text = `${title}${extras.length > 0 ? ` (${extras})` : ""}`;
    } else result satisfies never;
  });
  const [code, signal] = await events.once(proc, "close");
  running = false;
  if (code !== 0) {
    const fmt = code ? `code ${code}` : `signal ${signal}`;
    const e: any = new Error(`ffmpeg failed with ${fmt}`);
    e.args = [ffmpeg, ...args].map(string.escapeShellArgument).join(" ");
    e.code = code;
    e.signal = signal;
    throw e;
  }
}

export interface Streams {
  audio: boolean;
  video: boolean;
}

export async function probeStreams(path: string): Promise<Streams> {
  const { stdout } = await subprocess.spawnAndWait({
    cmd: [
      "ffprobe",
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type",
      path.toString(),
      "-of",
      "default=noprint_wrappers=1:nokey=1",
    ],
    stdio: "pipe",
  });

  const lines = new TextDecoder().decode(stdout!).trim().split("\n");
  return {
    audio: lines.includes("audio"),
    video: lines.includes("video"),
  };
}

export type Line =
  | { kind: "ignore" }
  | { kind: "log"; level: "info" | "warn" | "error"; message: string }
  | {
    kind: "progress";
    frame: number;
    totalFrames: number;
    speed: string | null;
    fps: number | null;
    rest: Record<string, string>;
  };

export const defaultExtraOptions = [
  "-hide_banner",
  "-stats",
];

export class Parse {
  parsingStart = true;
  inIndentedIgnore: null | "out" | "inp" | "other" = null;
  durationTime = 0;
  targetFps: number | null = null;

  hlsFile: string | null = null;
  durationFrames = 0;

  onLine(line: string): Line {
    line = line.trimEnd();
    if (/^frame=/.test(line)) {
      if (this.parsingStart) {
        this.parsingStart = false;
        this.durationFrames = Math.ceil(
          (this.targetFps ?? 25) * this.durationTime,
        );
      }
      const parts = Object.fromEntries(
        [...line.matchAll(/\b([a-z0-9]+)=\s*([^ ]+)(?= |$)/ig)].map((
          [, k, v],
        ) => [k, v]),
      );
      const { frame, fps, speed, ...rest } = parts;
      return {
        kind: "progress",
        frame: Number(frame),
        totalFrames: this.durationFrames,
        fps: Number(fps),
        speed,
        rest,
      };
    }

    if (this.parsingStart) {
      if (this.inIndentedIgnore) {
        if (line.startsWith(" ") || line.startsWith("\t")) {
          line = line.trimStart();
          if (this.inIndentedIgnore === "inp") {
            const match = line.match(/^Duration: (\d+):(\d+):(\d+\.\d+)/);
            if (match) {
              const [h, m, s] = match.slice(1).map((x) => Number(x));
              this.durationTime = Math.max(
                this.durationTime,
                h * 60 * 60 + m * 60 + s,
              );
            }
            if (!this.targetFps) {
              const match = line.match(/^Stream.*, (\d+) fps/);
              if (match) this.targetFps = Number(match[1]);
            }
          }
          return { kind: "ignore" };
        }
        this.inIndentedIgnore = null;
      }
      if (line === "Press [q] to stop, [?] for help") {
        return { kind: "ignore" };
      }
      if (line === "Stream mapping:") {
        this.inIndentedIgnore = "other";
        return { kind: "ignore" };
      }
      if (line.startsWith("Output #") || line.startsWith("Input #")) {
        this.inIndentedIgnore = line.slice(0, 3).toLowerCase() as "inp" | "out";
        return { kind: "ignore" };
      }
    }

    const hlsMatch = line.match(/.*Opening '(.+)' for writing/);
    if (hlsMatch) {
      if (!hlsMatch[1].endsWith(".tmp")) {
        this.hlsFile = path.basename(hlsMatch[1]);
      }
      return { kind: "ignore" };
    }

    let level: Extract<Line, { kind: "log" }>["level"] = "info";
    if (line.toLowerCase().includes("err")) level = "error";
    else if (line.toLowerCase().includes("warn")) level = "warn";

    return { kind: "log", level, message: line };
  }
}

import * as child_process from "node:child_process";
import * as subprocess from "lib/subprocess.ts";
import * as readline from "node:readline";
import * as process from "node:process";
import events from "node:events";
import * as path from "node:path";
import type * as progress from "lib/log/progress.ts";
import * as string from "lib/string.ts";
