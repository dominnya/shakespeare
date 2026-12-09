/*
 * ffmpeg & ffprobe for video frames, cover art, waveforms and scaled
 * images. Inputs are URLs (presigned storage links), so ffmpeg reads only
 * the ranges it needs instead of whole files. Both tools are optional:
 * without them, previews fall back to cards.
 */

export interface MediaTools {
  ffmpeg: string;
  ffprobe: string;
}

let tools: MediaTools | null | undefined;

/** ffmpeg & ffprobe from FFMPEG_PATH / FFPROBE_PATH or the PATH. */
export function findMediaTools(): MediaTools | null {
  if (tools !== undefined) return tools;
  const ffmpeg = process.env.FFMPEG_PATH || Bun.which("ffmpeg");
  const ffprobe = process.env.FFPROBE_PATH || Bun.which("ffprobe");
  tools = ffmpeg && ffprobe ? { ffmpeg, ffprobe } : null;
  if (!tools)
    console.warn(
      "[shakespeare] ffmpeg/ffprobe not found: videos, audio and large images get simpler previews",
    );
  return tools;
}

const MAX_OUTPUT = 32 * 1024 * 1024;

async function run(
  command: string[],
  { timeout = 30_000, input }: { timeout?: number; input?: Uint8Array } = {},
): Promise<Uint8Array> {
  const child = Bun.spawn(command, {
    stdin: input ? new Blob([input as Uint8Array<ArrayBuffer>]) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const timer = setTimeout(() => child.kill(), timeout);
  try {
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).arrayBuffer(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0)
      throw new Error(
        `${command[0]?.split(/[\\/]/).pop()} exited with ${code}: ${stderr.trim().slice(-500)}`,
      );
    if (stdout.byteLength > MAX_OUTPUT) throw new Error("Output too large");
    return new Uint8Array(stdout);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Media containers & image formats only. Playlists (HLS, concat, ...) are
 * left out on purpose: an upload posing as a video could otherwise make
 * ffmpeg fetch other URLs, internal ones included.
 */
const FORMATS = [
  "mov",
  "matroska",
  "avi",
  "flv",
  "mpegts",
  "mpeg",
  "asf",
  "ogg",
  "mp3",
  "wav",
  "w64",
  "flac",
  "aac",
  "aiff",
  "ape",
  "wv",
  "amr",
  "caf",
  "image2",
  "png_pipe",
  "jpeg_pipe",
  "webp_pipe",
  "gif",
  "bmp_pipe",
  "tiff_pipe",
  "jpegxl_pipe",
  "qoi_pipe",
  "psd_pipe",
  "ico",
].join(",");

/**
 * Input options: allowed formats & protocols, and giving up on stalled
 * network reads instead of hanging.
 */
const NETWORK = [
  "-format_whitelist",
  FORMATS,
  "-protocol_whitelist",
  "file,http,https,tcp,tls",
  "-rw_timeout",
  "15000000",
];
const QUIET = ["-hide_banner", "-loglevel", "error", "-nostdin"];

export interface ProbeResult {
  /** Seconds */
  duration: number | null;
  width: number | null;
  height: number | null;
  hasVideo: boolean;
  /** Embedded cover art of audio files */
  hasCover: boolean;
  title: string | null;
  artist: string | null;
}

interface FfprobeOutput {
  format?: { duration?: string; tags?: Record<string, string> };
  streams?: {
    codec_type?: string;
    width?: number;
    height?: number;
    duration?: string;
    disposition?: { attached_pic?: number };
    tags?: Record<string, string>;
    side_data_list?: { rotation?: number }[];
  }[];
}

function tag(tags: Record<string, string> | undefined, name: string) {
  if (!tags) return null;
  const key = Object.keys(tags).find(key => key.toLowerCase() === name);
  const value = key ? tags[key]?.trim() : "";
  return value ? value.slice(0, 200) : null;
}

export async function probe(
  tools: MediaTools,
  input: string,
): Promise<ProbeResult> {
  const output = await run(
    [
      tools.ffprobe,
      ...NETWORK,
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      input,
    ],
    { timeout: 20_000 },
  );
  const result = JSON.parse(new TextDecoder().decode(output)) as FfprobeOutput;
  const streams = result.streams ?? [];
  const video = streams.find(
    stream =>
      stream.codec_type === "video" && !stream.disposition?.attached_pic,
  );
  const duration = Number(result.format?.duration ?? video?.duration);

  let width = video?.width ?? null;
  let height = video?.height ?? null;
  const rotation = Math.abs(video?.side_data_list?.[0]?.rotation ?? 0);
  if (rotation === 90 || rotation === 270) [width, height] = [height, width];

  return {
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
    width,
    height,
    hasVideo: !!video,
    hasCover: streams.some(stream => stream.disposition?.attached_pic === 1),
    title: tag(result.format?.tags, "title"),
    artist: tag(result.format?.tags, "artist"),
  };
}

/** Longest side of scaled frames & images. */
const MAX_SIDE = 1280;
const fitScale = (max: number) =>
  `scale='min(${max},iw)':'min(${max},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;

const JPEG_OUTPUT = [
  "-frames:v",
  "1",
  "-c:v",
  "mjpeg",
  "-q:v",
  "3",
  "-f",
  "image2pipe",
  "pipe:1",
];
const PNG_OUTPUT = [
  "-frames:v",
  "1",
  "-c:v",
  "png",
  "-f",
  "image2pipe",
  "pipe:1",
];

/**
 * A representative frame (not a black fade-in) from about a tenth into
 * the video, as JPEG.
 */
export function videoFrame(
  tools: MediaTools,
  input: string,
  duration: number | null,
): Promise<Uint8Array> {
  const at = duration ? Math.min(duration * 0.1, 5) : 0;
  return run([
    tools.ffmpeg,
    ...QUIET,
    ...NETWORK,
    "-ss",
    at.toFixed(2),
    "-i",
    input,
    "-an",
    "-vf",
    `thumbnail=24,${fitScale(MAX_SIDE)},format=yuvj420p`,
    ...JPEG_OUTPUT,
  ]);
}

/** Embedded cover art of an audio file, as JPEG. */
export function coverArt(tools: MediaTools, input: string) {
  return run([
    tools.ffmpeg,
    ...QUIET,
    ...NETWORK,
    "-i",
    input,
    "-map",
    "0:v:0",
    "-vf",
    `${fitScale(600)},format=yuvj420p`,
    ...JPEG_OUTPUT,
  ]);
}

/** The audio's waveform in `color` on transparent, as PNG. */
export function waveform(
  tools: MediaTools,
  input: string,
  color: string,
): Promise<Uint8Array> {
  return run(
    [
      tools.ffmpeg,
      ...QUIET,
      ...NETWORK,
      "-i",
      input,
      "-filter_complex",
      `aformat=channel_layouts=mono,showwavespic=s=1080x220:colors=${color.replace("#", "0x")}:scale=sqrt`,
      ...PNG_OUTPUT,
    ],
    { timeout: 60_000 },
  );
}

/**
 * An image scaled down for previews: JPEG, with transparent areas laid on
 * the cards' background colour (JPEG has no transparency).
 */
export function scaledImage(
  tools: MediaTools,
  input: string,
  max = 1024,
): Promise<Uint8Array> {
  return run([
    tools.ffmpeg,
    ...QUIET,
    ...NETWORK,
    "-i",
    input,
    "-filter_complex",
    `[0:v]${fitScale(max)},format=rgba,split[image][base];[base]drawbox=c=0x2A2A2A@1:t=fill[background];[background][image]overlay=format=auto,format=yuvj420p`,
    ...JPEG_OUTPUT,
  ]);
}

/** Re-encodes a PNG (a card with photos in it) as a smaller JPEG. */
export function pngToJpeg(tools: MediaTools, png: Uint8Array) {
  return run(
    [
      tools.ffmpeg,
      ...QUIET,
      "-f",
      "png_pipe",
      "-i",
      "pipe:0",
      "-vf",
      "format=yuvj420p",
      ...JPEG_OUTPUT,
    ],
    { input: png },
  );
}
