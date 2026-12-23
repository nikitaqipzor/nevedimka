import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { StoryVoice } from "@nevidimka/db";

const execute = promisify(execFile);
const reel = fileURLToPath(new URL("../../../scripts/life-reel/", import.meta.url));

export interface Narration {
  gap?: {at:number; seconds:number};
  duration: number;
  speed: number;
  cues: [number, number][];
}

export async function narrate(cwd: string, text: string, voice: StoryVoice, max: number): Promise<Narration> {
  if (process.platform !== "win32" || !["Pavel", "Irina"].includes(voice)) throw new Error("Voice unavailable");
  await writeFile(join(cwd, "story.txt"), text);
  await execute("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", join(reel, "voice.ps1"), "-Voice", voice],
    { cwd, windowsHide: true, timeout: 18000 });
  const { stdout } = await execute("ffprobe", ["-v", "error", "-show_entries", "format=duration",
    "-of", "csv=p=0", "speech.wav"], { cwd, timeout: 8000, windowsHide: true });
  const seconds = Number(stdout);
  const speed = Math.max(1, seconds / max);
  if (!(seconds > 0) || speed > 1.28) throw new Error("Narration too long");
  const cues: [number, number][] = [];
  for (const line of (await readFile(join(cwd, "times.txt"), "ascii")).trim().split(/\r?\n/)) {
    const [pos, time] = line.split(" ").map(Number);
    if (Number.isFinite(time)) cues.push([pos, 0.32 + time / 1000 / speed]);
  }
  return { duration: seconds / speed, speed, cues };
}

// Reuse the original, deterministic D minor score. No tracks or speech are
// fetched over the network. A soft stereo delay opens space for the narrator.
export async function soundtrack(cwd: string, seconds: number) {
  const script = "import sys;sys.path.insert(0,sys.argv[1]);from soundtrack import music;music(float(sys.argv[2]))";
  await execute("python", ["-I", "-B", "-c", script, reel, String(seconds + 1)],
    { cwd, windowsHide: true, timeout: 30000 });
  return [
    "[0:a]asplit=2[lead][key]",
    `[1:a]aresample=48000,asplit=2[l][r]`,
    "[r]adelay=21,lowpass=f=4200[tail]",
    "[l][tail]join=inputs=2:channel_layout=stereo,volume=0.44," +
      `afade=t=in:d=1.4,afade=t=out:st=${Math.max(0, seconds - 2.5)}:d=2.4[music]`,
    "[music][key]sidechaincompress=threshold=0.025:ratio=5:attack=18:release=550:makeup=1[bed]",
    "[lead][bed]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.93:level=false:latency=true[mix]",
  ].join(";");
}
