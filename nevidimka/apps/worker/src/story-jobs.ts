import { lstat, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  claimStoryExport, finishStoryExport, getStoryEvidencePath, getStoryMedia, type StoryScene,
} from "@nevidimka/db";
import { produceStory } from "./story-documentary.js";

const evidenceDir = fileURLToPath(new URL("../../bot/storage/evidence", import.meta.url));

async function loadStoryMedia(userId: string, media: NonNullable<StoryScene["media"]>) {
  if (media.source === "entry") return getStoryMedia(userId, media.id, "entry");
  // Match the bot's UUID filenames under its evidence directory only.
  const path = await getStoryEvidencePath(userId, media.id);
  if (!path || dirname(path) !== evidenceDir || !/^[a-f0-9-]{36}\.(mp4|ogg)$/i.test(basename(path))) return null;
  const safePath = join(evidenceDir, basename(path));
  const stat = await lstat(safePath).catch(() => null);
  if (!stat?.isFile() || stat.size > 20971520) return null;
  const bytes = await readFile(safePath).catch(() => null);
  return bytes ? { bytes, mime: media.mime } : null;
}

export async function processStoryExport() {
  const job = await claimStoryExport();
  if (!job) return;
  try {
    const result=await produceStory(job.scenes, media=>loadStoryMedia(job.userId, media));
    await finishStoryExport(job,result.bytes,result.skipped,result.warnings,result.scenes);
  } catch {
    await finishStoryExport(job, null);
    throw new Error("Story export failed");
  }
}
