interface Av1Preset {
  id: string;
  preset: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  mbitMax?: number;
  crf: number;
  maxHeight?: number;
  depth?: 8 | 10;
}
interface OpusPreset {
  id: string;
  audioKbit: number;
}

export const videoFormats: Av1Preset[] = [
  {
    id: "au", // AV1 Ultra-High
    preset: 1,
    crf: 28,
    depth: 10,
    mbitMax: 30,
  },
  {
    id: "ah", // AV1 High
    preset: 2,
    mbitMax: 5,
    crf: 35,
    depth: 10,
  },
  {
    id: "am", // AV1 Medium
    preset: 2,
    mbitMax: 2,
    crf: 40,
    maxHeight: 900,
  },
  {
    id: "al", // AV1 Low
    preset: 2,
    mbitMax: 1.25,
    crf: 40,
    maxHeight: 600,
  },
  {
    id: "ad", // AV1 Data-saving
    preset: 1,
    mbitMax: 0.5,
    crf: 10, // highest quality clamping to 0.5
    maxHeight: 360,
  },
];
export const audioFormats: OpusPreset[] = [
  { id: "h", audioKbit: 192 },
  { id: "m", audioKbit: 128 },
  { id: "d", audioKbit: 64 },
];

export const imageSizes = [64, 128, 256, 512, 1024, 2048];
export const imagePresets = [
  {
    ext: ".webp",
    args: [
      "-lossless",
      "0",
      "-compression_level",
      "6",
      "-quality",
      "95",
      "-method",
      "6",
    ],
  },
  {
    ext: ".avif",
    args: [
      "-c:v",
      "libaom-av1",
      "-crf",
      "30",
      "-pix_fmt",
      "yuv420p10le",
    ],
  },
  {
    ext: ".jxl",
    args: [
      "-c:v",
      "libjxl",
      "-distance",
      "0.8",
      "-effort",
      "9",
      "-update",
      "1",
      "-frames:v",
      "1",
    ],
  },
];

export async function getVideoInputArgs(path: Path): Promise<InputArgs> {
  const config = await path.parent!.join("." + path.replaceExt(".json").base)
    .readIfExists<any>("json");
  if (config) {
    if (config.encoder && typeof config.encoder.videoSrc === "string") {
      const { videoSrc, audioSrc, rate } = config.encoder;
      return {
        both: [
          ...(rate ? ["-r", String(rate)] : []),
          "-i",
          String(videoSrc),
          ...audioSrc ? ["-i", path.toString()] : [],
        ],
        video: [
          ...(rate ? ["-r", String(rate)] : []),
          "-i",
          String(videoSrc),
        ],
        audio: audioSrc
          ? ["-i", String(audioSrc)]
          : (await ffmpeg.probeStreams(path)).audio
          ? ["-i", path.toString()]
          : null,
      };
    }
  }
  const streams = await ffmpeg.probeStreams(path);
  return {
    both: ["-i", path.toString()],
    video: streams.video ? ["-i", path.toString()] : null,
    audio: streams.audio ? ["-i", path.toString()] : null,
  };
}

export interface InputArgs {
  both: string[];
  video: string[] | null;
  audio: string[] | null;
}

export const opusFileName = "tmp.opus.webm";
export const av1FileName = "tmp.av1.mp4";

export function getAv1VideoArgs(
  av1: Av1Preset,
  videoInputArgs: string[],
  outDir: Path,
) {
  const { preset, mbitMax, crf, maxHeight, depth } = av1;
  const cmd = [...videoInputArgs];

  cmd.push("-c:v", "libsvtav1");
  cmd.push(
    "-svtav1-params",
    [
      `preset=${preset}`,
      "keyint=2s",
      depth && `input-depth=${depth}`, // EncoderBitDepth
      `crf=${crf}`, // ConstantRateFactor
      mbitMax && `mbr=${mbitMax}m`, // MaxBitRate
      "tune=1", // Tune, PSNR
      "enable-overlays=1", // EnableOverlays
      "fast-decode=1", // FastDecode
      "scm=2", // ScreenContentMode, adaptive
    ].filter(Boolean).join(":"),
  );
  if (maxHeight != null) {
    cmd.push("-vf", `scale=-2:min(${maxHeight}\\,ih)`);
  }

  cmd.push("-y");
  cmd.push(outDir.join(av1FileName).toString());

  return cmd;
}

export function getOpusAudioArgs(
  opus: OpusPreset,
  audioInputArgs: string[],
  outDir: Path,
) {
  const { audioKbit } = opus;
  const cmd = [...audioInputArgs];

  cmd.push("-vn");

  cmd.push("-c:a", "libopus");
  cmd.push("-b:a", audioKbit + "k");

  cmd.push("-y");
  cmd.push(outDir.join(opusFileName).toString());

  return cmd;
}

export function getMpegDashArgs(
  videos: Path[],
  audios: Path[],
  outDir: Path,
) {
  const cmd = [];

  // inputs
  videos.forEach((v) => cmd.push("-i", v.toString()));
  audios.forEach((a) => cmd.push("-i", a.toString()));

  // map streams
  videos.forEach((_, i) => cmd.push("-map", `${i}:0`));
  audios.forEach((_, i) => cmd.push("-map", `${videos.length + i}:0`));

  cmd.push("-c", "copy");
  cmd.push("-f", "dash");
  cmd.push("-seg_duration", "4");
  cmd.push("-init_seg_name", "d/$RepresentationID$.init.$ext$");
  cmd.push("-media_seg_name", "d/$RepresentationID$.$Number$.$ext$");
  cmd.push("-use_timeline", "1");
  cmd.push("-use_template", "1");

  // calculate actual dimensions per video
  const videoAdaptationSets = videos
    .map((_, i) => `id=${i},streams=${i}`)
    .join(" ");

  let adaptationSets = videoAdaptationSets;
  if (audios.length > 0) {
    const audioId = videos.length;
    const audioIndices = audios.map((_, i) => videos.length + i).join(",");
    adaptationSets += ` id=${audioId},streams=${audioIndices}`;
  }

  cmd.push("-adaptation_sets", adaptationSets);
  cmd.push("-y");
  cmd.push(outDir.join("dash.mpd").toString());

  return cmd;
}

interface HlsPreset {
  id: string;
  videoBitrate: string;
  audioBitrate: string;
  maxHeight: number;
}

const hlsPresets: HlsPreset[] = [
  { id: "0", videoBitrate: "3000k", audioBitrate: "192k", maxHeight: 1080 },
  { id: "1", videoBitrate: "1200k", audioBitrate: "128k", maxHeight: 720 },
  { id: "2", videoBitrate: "400k", audioBitrate: "96k", maxHeight: 580 },
];

export function getH264HlsArgs(
  inputArgs: InputArgs,
  outDir: Path,
) {
  const cmd = [...inputArgs.both];

  if (inputArgs.audio) {
    // with audio: create v+a pairs for each preset
    hlsPresets.forEach(() => {
      cmd.push("-map", "0:v:0", "-map", "0:a:0");
    });

    hlsPresets.forEach((preset, i) => {
      const vIdx = i * 2;
      const aIdx = i * 2 + 1;
      // deno-fmt-ignore
      cmd.push(
        `-c:${vIdx}`, "libx264",
        `-b:v:${vIdx}`, preset.videoBitrate,
        `-filter:${vIdx}`, `scale=-2:min(${preset.maxHeight}\\,ih)`,
        `-c:${aIdx}`, "aac",
        `-b:a:${aIdx}`, preset.audioBitrate,
      );
    });

    cmd.push(
      "-var_stream_map",
      hlsPresets.map((_, i) => `v:${i},a:${i}`).join(" "),
    );
  } else {
    // video only: single stream per preset
    hlsPresets.forEach(() => {
      cmd.push("-map", "0:v:0");
    });

    hlsPresets.forEach((preset, i) => {
      // deno-fmt-ignore
      cmd.push(
        `-c:v:${i}`, "libx264",
        `-b:v:${i}`, preset.videoBitrate,
        `-filter:v:${i}`, `scale=-2:min(${preset.maxHeight}\\,ih)`,
      );
    });

    cmd.push(
      "-var_stream_map",
      hlsPresets.map((_, i) => `v:${i}`).join(" "),
    );
  }

  // deno-fmt-ignore
  cmd.push(
    "-f", "hls",
    "-hls_time", "2",
    "-hls_list_size", "0",
    "-hls_segment_type", "fmp4",
    "-hls_allow_cache", "1",
    "-master_pl_name", "master.m3u8",
    "-hls_segment_filename", "hls.%v.%03d.ts",
    "-y",
    outDir.join("hls.%v.m3u8").toString(),
  );

  return cmd;
}

import type { Path } from "#sitegen/path";
import * as ffmpeg from "lib/subprocess/ffmpeg.ts";
