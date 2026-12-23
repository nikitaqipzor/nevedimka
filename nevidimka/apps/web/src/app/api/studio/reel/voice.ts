import { execFile } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { readReel, reelMedia } from "@nevidimka/db";
import type { Scene } from "@/lib/reelPlan";

const run = promisify(execFile);
const formats: Record<string, string> = {
  "image/jpeg": "jpeg_pipe", "image/png": "png_pipe", "image/webp": "webp_pipe",
  "video/mp4": "mov", "video/webm": "matroska", "video/quicktime": "mov",
  "audio/mpeg": "mp3", "audio/wav": "wav", "audio/ogg": "ogg",
  "audio/webm": "matroska", "audio/mp4": "mov",
};
const messages: Record<string, string> = {
  duration: "Запиши от 1 до 88 секунд речи.",
  "no-speech": "Речь не слышна. Проверь микрофон или выбери другую запись.",
  "too-long": "Сократи рассказ до 160 слов и 88 секунд.",
  short: "Не хватает видео для длинной паузы. Добавь более длинный клип или фото.",
  whisper: "Распознавание на компьютере недоступно. Выбери сценарий из текста.",
  media: "Не удалось прочитать материал. Проверь форматы видео и голоса.",
};
let busy = false;

// Read only a previously saved version, with the same ownership and source checks as rendering.
export async function voiceStory(user: string, id: string) {
  if (busy) return { message: "Идёт распознавание. Повтори через минуту." };
  busy = true;
  let dir: string | undefined;
  try {
    const row = await readReel(user, id);
    if (!row?.plan.voice || !row.plan.assets.length) throw Error("media");
    const folder = await mkdtemp(join(tmpdir(), "nevidimka-speech-"));
    dir = folder;
    async function input(key: string, name: string, prefix: "sound" | "visual") {
      const file = await reelMedia(user, id, key);
      if (!file || !formats[file.mime] || file.mime.startsWith("audio/") !== (prefix === "sound"))
        throw Error("media");
      await writeFile(join(folder, name), file.bytes);
      return formats[file.mime];
    }
    const voice = await input(row.plan.voice, "voice", "sound");
    const shots: string[] = [];
    for (const key of row.plan.assets) shots.push(await input(key, String(shots.length), "visual"));
    await writeFile(join(folder,"phone.json"), JSON.stringify({ voice, formats: shots }));
    const script = resolve(process.cwd(), "../../scripts/life-reel/phone.py");
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
      /^(path|pathext|systemroot|windir|userprofile|localappdata|appdata|programfiles|programdata|temp|tmp|comspec|homedrive|homepath|number_of_processors|processor_architecture)$/i.test(k)));
    const { stdout } = await run("python", ["-B","-X","utf8",script,"web"], {
      cwd: folder, env: { ...env, NODE_ENV: process.env.NODE_ENV }, timeout: 200000, windowsHide: true, maxBuffer: 256 * 1024,
    }).catch((error) => ({ stdout: String(error.stdout || "{}") }));
    const result = JSON.parse(stdout) as { scenes?: Scene[]; repeats?: boolean; error?: string };
    if (!result.scenes?.length)
      return { message: messages[result.error || ""] || "Не удалось распознать запись. Попробуй снова." };
    return { scenes: result.scenes.map(s => ({ ...s, source: "manual" })), repeats: result.repeats };
  } finally {
    busy = false;
    if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

