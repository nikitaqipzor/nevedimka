import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { StoryMedia } from "@nevidimka/db";

const run = promisify(execFile);
const audio = new Map([["audio/mp4", "mov"], ["audio/webm", "matroska"], ["audio/ogg", "ogg"],
  ["audio/mpeg", "mp3"], ["audio/wav", "wav"]]);
let inUse = false;

// Same offline small model as the local reel editor. No model downloads or
// remote ASR. A missing interpreter must never prevent saving the recording.
export async function transcribeStory(media: StoryMedia): Promise<string | null> {
  const format = audio.get(media.mime);
  if (!format || inUse) return null;
  inUse = true;
  let cwd: string | undefined;
  try {
    cwd = await mkdtemp(join(tmpdir(), "story-voice-"));
    const config = process.env.LOCALAPPDATA;
    const python = config && await readFile(join(config, "Nevidimka", "whisper-python.txt"), "utf8")
      .then(s => s.trim()).catch(() => "");
    const script = resolve(process.cwd(), "../../scripts/life-reel/transcribe.py");
    await writeFile(join(cwd, "recording"), media.bytes);
    const { stderr } = await run("ffmpeg", ["-nostdin", "-hide_banner", "-protocol_whitelist", "file", "-f", format,
      "-i", "recording", "-map", "0:a:0", "-t", "90", "-ar", "16000", "-ac", "1", "-af", "volumedetect", "-c:a", "pcm_s16le",
      "speech.wav"], { cwd, timeout: 15000, windowsHide: true });
    if (Number(stderr.match(/max_volume: ([-\d.]+) dB/)?.[1]) < -55) return null;
    await run(python || "python", ["-I", "-B", script], { cwd, timeout: 140000, windowsHide: true });
    const words = JSON.parse(await readFile(join(cwd, "spoken.json"), "utf8")) as [string, number, number][];
    return words.map(w => w[0]).join(" ").replace(/\s+([.,!?])/g, "$1").replace(/\0/g, "").trim() || null;
  } catch {
    return null;
  } finally {
    inUse = false;
    if (cwd) await rm(cwd, { recursive: true, force: true }).catch(() => undefined);
  }
}
