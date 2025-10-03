// Theoretical minimum browser support: Safari v6, Chrome v23, Firefox v42

// Polyfill for old browsers.
type PlaybackMode = "av1" | "hls-polyfill" | "hls-native" | "none";
let mode: Promise<PlaybackMode> | null = null;
let hls: Promise<typeof import("hls.js")> | null = null;

Promise.allSettled ??= <T>(promises: Iterable<T | PromiseLike<T>>) =>
  Promise.all(Array.from(promises, (p) =>
    Promise.resolve(p)
      .then(
        (value) => ({ status: "fulfilled" as const, value }),
        (reason) => ({ status: "rejected" as const, reason }),
      )));

globalThis.hydrateVideo = function hydrateVideo(container) {
  mode ??= decidePlaybackMode();
  mode.then((mode) => hydrateVideoInner(container, mode));
};

Array.from(
  document.querySelectorAll<HTMLElement>(".clover-video"),
  (container) => hydrateVideo(container),
);

function decidePlaybackMode(): Promise<PlaybackMode> {
  return shouldPlayAv1().catch(() => ({ hardware: false, supported: false }))
    .then((av1): Awaitable<PlaybackMode> => {
      // Native AV1 with DASH Polyfill
      // (Chrome v70, Safari v17 on M3/A17 chip, Firefox v67)
      if (av1.hardware) return "av1";
      if (av1.supported) {
        // Software decoding is too slow to use, unfortunately.
        // Consider a device like a 2014 two core laptop.
        console.warn(`implements non-accelerated av1+opus`);
      } else {
        console.warn(`does not implement av1+opus`);
      }

      // Native HLS support (Safari v6)
      const video = document.querySelector("video")!;
      if (video.canPlayType("application/x-mpegURL")) {
        return "hls-native";
      }

      return (hls ??= import("/js/scripts/vendor/hls.js"))
        .then((hls): PlaybackMode => {
          // Polyfill HLS (Chrome 23, Firefox 42, IE11 on Win8)
          // TODO: ES modules have a minimum of Chrome 63 or Firefox 60
          if (hls.default.isSupported()) return "hls-polyfill";
          // Other browsers
          return "none";
        });
    })
    .catch((): PlaybackMode => "none")
    .then((mode) => {
      console.info(`selected playback mode: ${mode}`);
      return mode;
    });
}

declare global {
  function hydrateVideo(container: HTMLElement): void;
}

function hydrateVideoInner(
  container: HTMLElement,
  mode: PlaybackMode,
) {
  const video = container.querySelector("video")!;
  if (video.hasAttribute("controls")) return;
  let src = video.getAttribute("data-src");
  if (!src) return;
  src = `/file${src}`;

  const dashFile = `${src}:/dash.mpd`;
  const hlsFile = `${src}:/master.m3u8`;

  if (mode === "av1") {
    import("/js/scripts/vendor/dash.js").then((dashjs) => {
      const player = dashjs.MediaPlayer().create();
      // This proxying is for ManagedMediaSource, exposing the HLS stream for AirPlay
      let mainSource: HTMLSourceElement | null = null;
      Object.defineProperty(video, "src", {
        get: () => false,
        set: (v) => {
          if (!mainSource) {
            mainSource = document.createElement("source");
            mainSource.src = v;
            video.appendChild(mainSource);
          } else {
            mainSource.src = v;
          }
        },
      });
      Object.defineProperty(video, "disableRemotePlayback", {
        get: () => false,
        set: () => {
          const source = document.createElement("source");
          source.src = hlsFile;
          video.appendChild(source);
        },
      });
      player.initialize(
        video,
        dashFile,
        false, // autoplay
        0, // start
      );
      video.controls = true;
    });
  } else if (mode === "hls-native") {
    const hlsSource = document.createElement("source");
    hlsSource.src = `${src}:/hls.m3u8`;
    video.appendChild(hlsSource);
    video.controls = true;
  } else if (mode === "hls-polyfill") {
    hls!.then((hls) => {
      const player = new hls.default();
      player.loadSource(hlsFile);
      player.attachMedia(video);
      video.controls = true;
    });
  } else {
    video.src = src;
    video.controls = true;
  }
}

declare global {
  var ManagedMediaSource: typeof MediaSource | null;
}

function shouldPlayAv1(): Promise<{ hardware: boolean; supported: boolean }> {
  const MediaSource = globalThis.ManagedMediaSource ?? globalThis.MediaSource;
  if (!MediaSource.isTypeSupported('audio/webm;codecs="opus"')) {
    return Promise.resolve({
      hardware: false,
      supported: false,
    });
  }

  if (navigator.vendor?.includes("Apple")) {
    const supported = !!MediaSource?.isTypeSupported(
      'video/mp4;codecs="av01.0.01M.08"',
    );
    return Promise.resolve({
      hardware: supported,
      supported,
    });
  } else {
    return navigator.mediaCapabilities.decodingInfo({
      type: "media-source",
      video: {
        contentType: 'video/mp4;codecs="av01.0.01M.08"',
        bitrate: 128_000,
        width: 1920,
        height: 1080,
        framerate: 30,
      },
    }).then((info) => ({
      hardware: !!info.powerEfficient,
      supported: !!info.supported,
    }));
  }
}
