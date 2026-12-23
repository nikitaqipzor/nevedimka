import { execFile } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { mkdir, mkdtemp, readFile, writeFile, rm, statfs, stat, readdir } from "node:fs/promises";
import { promisify } from "node:util";
import { claimReel, readReel, markReel, reelMedia, type ReelClaim } from "@nevidimka/db";

const exec = promisify(execFile);
const mediaEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  /^(path|pathext|systemroot|windir|userprofile|localappdata|appdata|programfiles|programdata|temp|tmp|comspec|homedrive|homepath|number_of_processors|processor_architecture)$/i.test(name)));
const root = join(tmpdir(), "nevidimka-reels-v1");
const render = fileURLToPath(new URL("../../../scripts/life-reel/montage.py", import.meta.url));
const formats: Record<string, string> = {
  "image/jpeg": "jpeg_pipe",
  "image/webp": "webp_pipe",
  "image/png": "png_pipe",
  "video/quicktime": "mov",
  "video/mp4": "mov",
  "video/webm": "matroska",
  "audio/mpeg": "mp3",
  "audio/mp4": "mov",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
  "audio/webm": "matroska",
};

export async function removeStaleJobs() {
  await mkdir(root, { recursive: true });
  for (const e of await readdir(root, { withFileTypes: true })) {
    if (!e.isDirectory() || !/^job-[a-z0-9]{6}$/i.test(e.name)) continue;
    const dir = join(root, e.name);
    const info = await stat(dir).catch(() => null);
    if (info && Date.now() - info.mtimeMs > 15 * 60 * 1000)
      await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
export function storageAvailable(free: number) {
  return free > 1024 ** 3;
}

export async function reelChecks() {
  await removeStaleJobs();
  for (const bin of ["ffmpeg", "ffprobe"]) await exec(bin, ["-version"], { windowsHide: true, env: mediaEnv, timeout: 10000 });
  const check = await exec(
    "python",
    [
      "-c",
      String.raw`import os,pathlib,subprocess,numpy
from pathlib import Path
assert Path(os.environ['WINDIR'],'Fonts','arial.ttf').is_file()
assert b' ass ' in subprocess.check_output(['ffmpeg','-hide_banner','-filters'])
cfg=Path(os.environ['LOCALAPPDATA'],'Nevidimka','whisper-python.txt')
exe=cfg.read_text(encoding='utf-8-sig').strip() if cfg.exists() else 'python'
try: print(subprocess.run([exe,'-I','-c',"from faster_whisper import WhisperModel; WhisperModel('small',device='cpu',compute_type='int8',local_files_only=True)"],timeout=60).returncode==0)
except Exception: print(False)`,
    ],
    { windowsHide: true, env: mediaEnv, timeout: 70000 },
  );
  const voices = await exec(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      "[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]::AllVoices.DisplayName",
    ],
    { windowsHide: true, env: mediaEnv, timeout: 15000 },
  ).catch(() => ({ stdout: "" }));
  return {
    whisper: check.stdout.includes("True"),
    pavel: voices.stdout.includes("Pavel"),
    irina: voices.stdout.includes("Irina"),
  };
}

function safeCode(error: unknown) {
  const e = error as { stdout?: string; message?: string };
  const code = (e.stdout || e.message || "").trim();
  return /^(?:revoked:[\d,]*|(?:short|media):\d+|media|voice-mismatch|no-speech|too-long|whisper|size|invalid-output|disk|timeout|synth)$/.test(
    code,
  )
    ? code
    : "render";
}

async function processLease(job: ReelClaim, dir: string) {
  const row = await readReel(job.userId, job.id);
  if (!row || row.status !== "speech" || row.attempts !== job.attempts) return;
  const plan = row.plan;
  const fs = await statfs(dir);
  if (!storageAvailable(fs.bsize * fs.bavail)) throw Error("disk");
  async function write(key: string, name: string) {
    const file = await reelMedia(job.userId, job.id, key);
    if (!file || !formats[file.mime]) throw Error("media");
    await writeFile(join(dir, name), file.bytes);
    return formats[file.mime];
  }
  const formatsList = [];
  for (const [i, key] of plan.assets.entries()) formatsList.push(await write(key, String(i)));
  const voice = plan.voice && (await write(plan.voice, "voice"));
  const music = plan.music && plan.music !== "auto" ? await write(plan.music, "music") : plan.music;
  await writeFile(
    join(dir, "plan.json"),
    JSON.stringify({
      scenes: plan.scenes,
      formats: formatsList,
      speaker: plan.speaker,
      voice,
      music,
      delay: plan.delay,
      height: plan.height,
    }),
  );
  if (!(await markReel(job, "speech"))) return;
  const ctrl = new AbortController();
  let stop = "",
    tick: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (tick) return;
    tick = (async () => {
      const phase = await readFile(join(dir, "phase"), "utf8").catch(() => "speech");
      if (!(await markReel(job, phase === "checking" ? "checking" : phase === "editing" ? "editing" : "speech"))) {
        stop = "cancelled";
        ctrl.abort();
      }
    })()
      .catch((e) => {
        stop = safeCode(e);
        ctrl.abort();
      })
      .finally(() => {
        tick = undefined;
      });
  }, 1800);
  const timeout = setTimeout(() => {
    stop = "timeout";
    ctrl.abort();
  }, 360000);
  try {
    await exec("python", ["-B", render], { cwd: dir, signal: ctrl.signal, windowsHide: true, env: mediaEnv, maxBuffer: 65536 });
  } catch (e) {
    throw stop ? Error(stop) : e;
  } finally {
    clearInterval(timer);
    clearTimeout(timeout);
    await tick;
  }
  if (!(await markReel(job, "checking"))) return;
  const metrics = JSON.parse(await readFile(join(dir, "metrics.json"), "utf8"));
  const bytes = await readFile(join(dir, "result.mp4"));
  if (await markReel(job, "ready", undefined, bytes))
    console.log(JSON.stringify({ event: "ready", attempt: job.attempts, ...metrics }));
}

export async function processReel() {
  const job = await claimReel();
  if (!job) return false;
  let dir: string | undefined;
  try {
    await mkdir(root, { recursive: true });
    dir = await mkdtemp(join(root, "job-"));
    await processLease(job, dir);
  } catch (e) {
    const code = safeCode(e);
    if (await markReel(job, "failed", code))
      console.warn(JSON.stringify({ event: "failed", reason: code.split(":")[0] }));
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return true;
}
