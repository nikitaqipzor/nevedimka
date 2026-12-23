import { execFile } from "node:child_process";
import type { ReportUpload } from "@nevidimka/db";
import { normalizeStoryMedia, storyLimit } from "../../story/entries/media";

// Strip container tags (including location), chapters and extra tracks
// before making a video visible to other accounts. Never share the source.
export async function reportUpload(file: File): Promise<ReportUpload | null> {
  if (!["image/jpeg","image/png","video/mp4","video/webm"].includes(file.type.split(";")[0])) return null;
  const source = await normalizeStoryMedia(file);
  if (!source) return null;
  const { mime, bytes } = source;
  if (mime === "image/jpeg") return { mime,bytes };
  if (mime !== "video/mp4" && mime !== "video/webm") return null;
  const mp4 = mime === "video/mp4";
  return new Promise(resolve => {
    const child = execFile("ffmpeg", [
      "-v","error","-xerror","-protocol_whitelist","cache,pipe","-f",mp4 ? "mov" : "matroska",
      "-read_ahead_limit","-1","-i","cache:pipe:0","-map","0:v:0","-map","0:a:0?",
      "-map_metadata","-1","-map_metadata:s","-1","-map_chapters","-1","-c","copy",
      ...(mp4 ? ["-movflags","frag_keyframe+empty_moov"] : []),"-f",mp4 ? "mp4" : "webm","pipe:1",
    ], { encoding: "buffer", maxBuffer: storyLimit, windowsHide: true, timeout: 20000 }, (err, out) => {
      resolve(err || !out.length || out.length > storyLimit ? null : { mime, bytes: out });
    });
    child.stdin?.on("error", () => {});
    child.stdin?.end(bytes);
  });
}
