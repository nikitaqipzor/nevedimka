import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCommand } from "@nevidimka/video";
import type { StoryScene } from "@nevidimka/db";
import { renderStory } from "../src/story-render.js";

test("a missing synthesizer and score produce a readable film with explicit warnings", async () => {
  const missing = async () => { throw new Error("offline"); };
  const { bytes, skipped, warnings } = await renderStory([
    { text: "Месяц в кадре", label: "Моя история", detail: "Март",
      cut: { voice: "Irina", music: true, edits: [{ index: 0, text: "Первая поездка", start: 0 }] } },
    { label: "Начало", text: "Первая поездка", detail: "День 3", dayNo: 3 },
    { label: "Итог", text: "Март", detail: "1 запись" },
  ], async () => null, { narrate: missing, soundtrack: missing });
  assert.equal(skipped, 0);
  assert.equal(warnings.length, 2);
  assert.match(warnings.join(" "), /голос/);
  assert.match(warnings.join(" "), /музыка/);
  assert.equal(bytes.toString("ascii", 4, 8), "ftyp");
});

test("renders a private MP4 with actual photo, moving clip, voice, text and a missing-source fallback", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "story-test-"));
  try {
    const generate = (name: string, args: string[]) => runCommand("ffmpeg", [
      "-hide_banner", "-v", "error", "-f", "lavfi", "-i", ...args, join(cwd, name),
    ]);
    await generate("photo.jpg", ["color=c=red:s=320x240", "-frames:v", "1"]);
    await generate("video.mp4", ["testsrc2=s=360x240:r=24:d=2", "-c:v", "libx264"]);
    await generate("voice.webm", ["sine=frequency=475:duration=2", "-c:a", "libopus"]);
    const frame = { label: "Начало  /  01.01.2026", text: "Первый шаг — 20%: [цель] ‘скобки’ %{}",
      detail: "Готово 1 из 2 · Записей 1" };
    const scenes: StoryScene[] = [
      { label: "Моя история", text: "180 дней, которые изменили меня", detail: "01.01.2026 — 29.06.2026" },
      { ...frame, media: { id: "photo.jpg", source: "entry", mime: "image/jpeg" } },
      { ...frame, media: { id: "video.mp4", source: "entry", mime: "video/mp4" } },
      { ...frame, media: { id: "voice.webm", source: "entry", mime: "audio/webm" } },
      { ...frame, media: { id: "missing", source: "report", mime: "audio/ogg" } },
      { label: "Итог", text: "Завершено задач — 1 из 2", detail: "Дней с записями и задачами — 3" },
    ];
    const { bytes, skipped } = await renderStory(scenes, async ({ id, mime }) => id === "missing"
      ? null : { bytes: await readFile(join(cwd, id)), mime });
    assert.equal(skipped, 1);
    assert.ok(bytes.length < 20971520);
    const path = join(cwd, "movie.mp4");
    await writeFile(path, bytes);
    const probe = await runCommand("ffprobe", ["-v", "error", "-of", "json", "-show_entries",
      "stream=codec_name,width,height:format=duration", path]);
    const info = JSON.parse(probe.stdout);
    assert.equal(info.streams[0].codec_name, "h264");
    assert.equal(info.streams[0].height, 1280);
    assert.equal(info.streams[1].codec_name, "aac");
    assert.ok(Math.abs(Number(info.format.duration) - 32) < 0.1);
    const audio = await runCommand("ffmpeg", ["-ss", "16.5", "-t", "1", "-i", path,
      "-vn", "-af", "volumedetect", "-f", "null", "-"]);
    assert.match(audio.stderr, /max_volume: -[1-3]?\d\.\d dB/);
    const video = await runCommand("ffmpeg", ["-v", "error", "-ss", "10.5", "-t", "1", "-i", path,
      "-an", "-f", "framemd5", "-"]);
    const hashes = video.stdout.split("\n").filter(line => line.startsWith("0,")).map(line => line.split(",").at(-1));
    assert.ok(new Set(hashes).size > 10);
    const photo = await runCommand("ffmpeg", ["-v", "error", "-ss", "5", "-i", path,
      "-vf", "crop=64:64:320:400,signalstats,metadata=print:file=-", "-frames:v", "1", "-f", "null", "-"]);
    assert.ok(Number(photo.stdout.match(/VAVG=([\d.]+)/)?.[1]) > 190);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
