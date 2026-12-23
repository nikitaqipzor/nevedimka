import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import type { StoryItem } from "@nevidimka/db";
import { buildStoryBook, makeStoryFilm, validStoryDay, storyId } from "../src/app/api/story/book";
import { normalizeStoryMedia } from "../src/app/api/story/entries/media";

const today = "2026-12-18";
const goal = { id: randomUUID(), status: "active", title: "Десять километров", milestones: ["Первая тренировка"] };
const item = (day: string, overrides: Partial<StoryItem> = {}): StoryItem => ({
  id: randomUUID(), day, text: "Заметка", source: "entry", status: null, mime: null, missionId: null, ...overrides,
});

test("accepts calendar dates through the user's local today and validates resource IDs", () => {
  for (const bad of ["2026-02-29", "2026-2-1", "2026-12-19", "today", 12, null, {}, "0000-01-01"]) {
    assert.equal(validStoryDay(bad, today), false);
  }
  assert.ok(validStoryDay("2024-02-29", today));
  assert.ok(validStoryDay(today, today));
  assert.ok(storyId.test(randomUUID()));
  assert.ok(!storyId.test("../media"));
});

test("daily, weekly, before and after and goal reports use recorded dates and task states", () => {
  const items = [
    item("2026-06-22", { text: "Было", missionId: goal.id }),
    item("2026-12-11", { source: "task", status: "done" }),
    item("2026-12-12", { source: "plan" }),
    item("2026-12-16", { source: "report", text: "Пять км", missionId: goal.id }),
    item(today, { source: "task", text: "Пробежка", status: "done", missionId: goal.id }),
    item(today, { source: "task", text: "Отдых", status: "planned", missionId: randomUUID() }),
    item(today, { text: "Десять км", mime: "image/jpeg" }),
  ];
  const book = buildStoryBook({ items, missions: [goal] }, today, today, goal.id, []);
  assert.equal(book.weekStart, "2026-12-12");
  assert.equal(book.day.done, 1);
  assert.equal(book.day.tasks, 2);
  assert.equal(book.week.entries, 3);
  assert.equal(book.week.days, 3);
  assert.equal(book.week.done, 1);
  assert.equal(book.goal?.state, "В работе");
  assert.equal(book.goal?.tasks, 1);
  assert.equal(book.goal?.moments.length, 3);
  assert.equal(book.comparison[0].text, "Было");
  assert.equal(book.comparison[1].photo, items[6].id);
  assert.match(book.comparison[1].text, /Десять км/);
  assert.equal(book.documentary.start, "2026-06-22");
  assert.equal(book.month.start, "2026-12-01");
  assert.equal(book.month.days, 4);
});

test("empty periods do not fabricate progress and one day cannot be a before/after pair", () => {
  for (const items of [[], [item(today)]]) {
    const book = buildStoryBook({ items, missions: [] }, today, today, null, []);
    assert.deepEqual(book.comparison, []);
    assert.equal(book.goal, null);
    assert.equal(book.month.scenes.length, items.length);
    assert.equal(book.day.done, 0);
  }
});

test("documentary covers exactly 180 days, samples start and end and stays within studio limits", () => {
  const items = Array.from({ length: 182 }, (_, i) =>
    item(new Date(Date.UTC(2026, 5, 21 + i)).toISOString().slice(0,10),
      { text: String(i) + " Спасибо".repeat(80), mime: i === 75 ? "video/mp4" : null }));
  const film = makeStoryFilm(items, today, "documentary");
  assert.equal(film.days, 180);
  assert.equal(film.scenes.length, 20);
  assert.match(film.scenes[0].text, /180 дней, которые изменили меня/);
  assert.match(film.scenes[1].label, /22.06.2026/);
  assert.match(film.scenes.at(-2)!.label, /18.12.2026/);
  assert.ok(film.scenes.some(s => s.media?.id === items[75].id));
  assert.ok(film.caption.length <= 500);
  assert.equal(film.fingerprint, makeStoryFilm(items, today, "documentary").fingerprint);
  items[75].text = "Другая запись";
  assert.notEqual(film.fingerprint, makeStoryFilm(items, today, "documentary").fingerprint);
  assert.equal(makeStoryFilm(items, today, "month").scenes.length, 10);
});

test("multiple attachments on one day retain their own identity and previous renders stay visible", () => {
  const items = ["image/jpeg", "audio/webm", "video/mp4"].map(mime => item(today, { mime }));
  const film = makeStoryFilm(items, today, "month");
  assert.deepEqual(film.scenes.slice(1,-1).map(s => s.media?.id), items.map(i => i.id));
  const id = randomUUID();
  const book = buildStoryBook({ items, missions: [] }, today, today, null,
    [{ id, fingerprint: "old", kind: "month", end: today, status: "ready", skipped: 1 }]);
  assert.equal(book.month.job, undefined);
  assert.equal(book.month.previous?.id, id);
});

test("uploads reject spoofed formats and strip metadata when normalizing photos", async () => {
  for (const type of ["image/jpeg", "video/mp4", "audio/webm", "image/svg+xml", "text/html"]) {
    assert.equal(await normalizeStoryMedia(new File(["<svg/>"], "bad", { type })), null);
  }
  const bytes = await sharp({ create: { width: 2200, height: 200, channels: 3, background: "red" } })
    .png().withMetadata().toBuffer();
  const result = await normalizeStoryMedia(new File([new Uint8Array(bytes)], "photo.png", { type: "image/png" }));
  assert.equal(result?.mime, "image/jpeg");
  const metadata = await sharp(result!.bytes).metadata();
  assert.equal(metadata.width, 1920);
  assert.equal(metadata.exif, undefined);
});

test("accepts a real MediaRecorder-compatible voice stream and rejects it as video", async () => {
  const { stdout } = await promisify(execFile)("ffmpeg", ["-v", "error", "-f", "lavfi", "-i",
    "sine=frequency=200:duration=0.3", "-c:a", "libopus", "-f", "webm", "pipe:1"], { encoding: "buffer" });
  const voice = new File([new Uint8Array(stdout)], "voice.webm", { type: "audio/webm;codecs=opus" });
  assert.equal((await normalizeStoryMedia(voice))?.mime, "audio/webm");
  assert.equal(await normalizeStoryMedia(new File([voice], "bad.webm", { type: "video/webm" })), null);
});
