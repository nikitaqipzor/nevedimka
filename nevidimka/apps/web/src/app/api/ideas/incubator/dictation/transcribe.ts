import { execFile } from "node:child_process";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AsrNotConfiguredError, transcribeVideoAudio } from "@nevidimka/video";
import { normalizeStoryMedia } from "../../../story/entries/media";
import { audioMime, formats, secondsLimit, voiceLimit } from "../../../../ideas/audio";

function pipe(command: string, args: string[], bytes: Buffer, timeout: number, maxBuffer: number) {
  return new Promise<Buffer>((resolve, reject) => {
    const child = execFile(command, args, { timeout, windowsHide: true, maxBuffer, encoding: "buffer" },
      (error, output) => error ? reject(error) : resolve(output));
    child.stdin?.on("error", () => {});
    child.stdin?.end(bytes);
  });
}

export class DictationError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// Bound the decoded duration as well as the size of compressed input. Forcing
// the demuxer and pipe protocol prevents a file from resolving external URLs.
export async function decodeRecording(req: Request) {
  const mime = audioMime(req.headers.get("content-type") ?? "");
  const format = formats.get(mime);
  if (!format) throw new DictationError(415, "Нужна запись WebM, OGG, MP3, M4A, AAC или WAV.");
  const reader = req.body?.getReader();
  if (!reader) throw new DictationError(400, "Нет записи.");
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > voiceLimit) {
      await reader.cancel();
      throw new DictationError(413, "Запись больше 6 МБ.");
    }
    parts.push(value);
  }
  const input = Buffer.concat(parts);
  const canonical = mime === "audio/x-m4a" ? "audio/mp4" : mime === "audio/x-wav" ? "audio/wav" : mime;
  if (mime !== "audio/aac" && !await normalizeStoryMedia(new File([input], "idea", { type: canonical }))) {
    throw new DictationError(422, "Не удалось прочитать запись. Выбери файл только со звуком.");
  }
  let wav: Buffer;
  try {
    wav = await pipe("ffmpeg", [
      "-nostdin", "-hide_banner", "-v", "error", "-protocol_whitelist", "pipe", "-f", format, "-i", "pipe:0",
      "-map", "0:a:0", "-map_metadata", "-1", "-t", String(secondsLimit + 2),
      "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-fflags", "+bitexact", "-f", "wav", "pipe:1",
    ], input, 15000, (secondsLimit + 3) * 32000);
  } catch {
    throw new DictationError(422, "Не удалось прочитать звук. Повтори запись.");
  }
  if (wav.length < 8000) throw new DictationError(422, "Слишком короткая запись. Произнеси фразу.");
  // Allow for encoder padding and the final MediaRecorder timeslice.
  if (wav.length > (secondsLimit + 1) * 32000) throw new DictationError(413, "Запись длиннее 90 секунд.");
  // A pipe isn't seekable, so ffmpeg leaves both chunk sizes at 0xffffffff.
  const data = wav.indexOf("data", 12);
  if (data < 12 || data + 8 >= wav.length) throw new DictationError(422, "Нет звука.");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.writeUInt32LE(wav.length - data - 8, data + 4);
  return wav;
}

// Explicitly offline. Only use an already provisioned interpreter and model.
const localScript = `
import io, sys, wave
import numpy as np
from faster_whisper import WhisperModel
with wave.open(io.BytesIO(sys.stdin.buffer.read())) as f:
    samples = np.frombuffer(f.readframes(16000 * 92), dtype="<i2").astype(np.float32) / 32768
model = WhisperModel("small", device="cpu", compute_type="int8", local_files_only=True, cpu_threads=4)
segments, _ = model.transcribe(samples, language="ru",
    vad_filter=True, beam_size=3, condition_on_previous_text=False)
sys.stdout.buffer.write(" ".join(s.text.strip() for s in segments).encode("utf-8"))
`;

export async function localTranscript(wav: Buffer) {
  const result = await pipe("python", ["-I", "-X", "utf8", "-c", localScript], wav, 90000, 65536);
  return result.toString("utf8").trim();
}

export async function transcribeRecording(wav: Buffer) {
  // In the personal Telegram deployment, keep PCM in memory and use only the local model.
  if (process.env.NEXT_PUBLIC_VOICE_ONLY === "1") return localTranscript(wav);
  // The project's shared ASR adapter accepts only a pathname. Never persist
  // the upload, use a private per-request scratch file for normalized PCM.
  const dir = await mkdtemp(join(tmpdir(), "incubator-"));
  const path = join(dir, "idea.wav");
  try {
    await writeFile(path, wav, { flag: "wx", mode: 0o600 });
    try {
      return (await transcribeVideoAudio(path)).fullText;
    } finally {
      await unlink(path);
    }
  } catch (err) {
    if (!(err instanceof AsrNotConfiguredError)) throw err;
  } finally {
    await rmdir(dir);
  }
  return localTranscript(wav);
}
