import { execFile } from "node:child_process";
import sharp from "sharp";
import type { StoryMedia } from "@nevidimka/db";

export const storyLimit = 20 * 1024 * 1024;
const formats = new Map([
  ["video/mp4", "mov"], ["video/webm", "matroska"], ["audio/mp4", "mov"],
  ["audio/ogg", "ogg"], ["audio/webm", "matroska"], ["audio/mpeg", "mp3"], ["audio/wav", "wav"],
]);

interface Stream {
  codec_name: string;
  codec_type: string;
  width?: number;
  height?: number;
}

function probe(bytes: Buffer, format: string): Promise<Stream[]> {
  return new Promise(resolve => {
    const child = execFile("ffprobe", ["-v", "error", "-protocol_whitelist", "pipe", "-f", format,
      "-show_entries", "stream=codec_type,codec_name,width,height", "-of", "json", "pipe:0"],
      { timeout: 10000, windowsHide: true, maxBuffer: 65536 }, (error, out) => {
        if (error) return resolve([]);
        try { resolve(JSON.parse(out).streams ?? []); } catch { resolve([]); }
      });
    // ffprobe may finish after reading just the header.
    child.stdin?.on("error", () => {});
    child.stdin?.end(bytes);
  });
}

export async function normalizeStoryMedia(file: File): Promise<StoryMedia | null> {
  if (!file.size || file.size > storyLimit) return null;
  const mime = file.type.split(";")[0].trim();
  const bytes = Buffer.from(await file.arrayBuffer());
  if (mime === "image/jpeg" || mime === "image/png") {
    try {
      const image = sharp(bytes, { limitInputPixels: 40000000 });
      if ("image/" + (await image.metadata()).format !== mime) return null;
      const jpg = await image.rotate().resize(1920, 1920, { fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#111316" }).jpeg({ quality: 90 }).toBuffer();
      return { mime: "image/jpeg", bytes: jpg };
    } catch { return null; }
  }
  const format = formats.get(mime);
  if (!format) return null;
  const streams = await probe(bytes, format);
  const video = streams.find(s => s.codec_type === "video");
  const audio = streams.find(s => s.codec_type === "audio");
  if (mime.startsWith("video")) {
    if (!video || !video.width || !video.height || video.width * video.height > 10000000 ||
        !(mime === "video/mp4" ? ["h264"] : ["vp8","vp9"]).includes(video.codec_name)) return null;
  } else if (!audio || video) return null;
  return { mime, bytes };
}
