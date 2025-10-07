interface Props {
  src: MediaFile | string;
  alt: string;
  displayWidthEstimate?: number | string;
  objectFit?: string;

  style?: string;
  class?: string;
}

export default function Image(
  { src, class: className, objectFit, style, displayWidthEstimate, ...rest }:
    Props,
) {
  src = typeof src === "object"
    ? src
    : UNWRAP(MediaFile.getByPath(src), `No file ${JSON.stringify(src)}`);

  const base = `/file${escapeUri(src.path)}`;
  if (src.extension === ".gif") {
    return <img src={base} class={className} style={style} {...rest} />;
  }

  const { width } = UNWRAP(src.parseDimensions());
  const targetSizes = transcodeRules.imageSizes.filter((w) => w < width);

  const sizes = displayWidthEstimate
    ? typeof displayWidthEstimate === "number"
      ? `${displayWidthEstimate}px`
      : displayWidthEstimate
    : `100vw`;

  return (
    <picture>
      {["jxl", "avif", "webp"].map((ext) => (
        <source
          type={`image/${ext}`}
          srcset={targetSizes.map((s) => `${base}:/${s}.${ext} ${s}w`)}
          sizes={sizes}
        />
      ))}
      <img
        src={base}
        class={className}
        {...rest}
        style={objectFit
          ? `object-fit:${objectFit};width:100%;height:100%${
            style ? ";" + style : ""
          }`
          : style}
      />
    </picture>
  );
}

import * as transcodeRules from "@/file-viewer/transcode-rules.ts";
import { MediaFile } from "@/file-viewer/models/MediaFile.ts";
import { escapeUri } from "@/file-viewer/format.ts";
import { UNWRAP } from "lib/assert.ts";
