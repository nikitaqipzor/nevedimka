import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { buildStoryBook, storyProgram, storyEpisode, type StoryItem } from "@nevidimka/db";
import { directDocumentary, grounded, validBriefs } from "../src/story-director.js";
import { renderStory } from "../src/story-render.js";
import { shotVariations, stillSubject } from "../src/story-stills.js";

const end = "2026-06-29";
function entry(n: number, text: string): StoryItem {
  return {
    id: randomUUID(),
    day: new Date(Date.UTC(2026, 0, n)).toISOString().slice(0, 10),
    text,
    mime: null,
    source: "entry",
    missionId: null,
    status: null,
  };
}
const notes = Array.from({ length: 180 }, (_, i) =>
  entry(
    i + 1,
    ["Утром тренировка.", "Взял заказ.", "В походе.", "Мама позвонила."][i % 4] + " День " + i + ".",
  ),
);

test("topics vary with evidence, limit three films, protect boundaries and fingerprints", () => {
  const p = storyProgram([entry(0, "Вчера"), ...notes, entry(181, "Завтра")], end);
  assert.equal(p.pool.length, 180);
  assert.equal(p.tracks.length, 3);
  assert.equal(new Set(p.tracks.map((t) => t.key)).size, 3);
  assert.equal(p.fingerprint, storyProgram([...notes].reverse(), end).fingerprint);
  assert.notEqual(p.fingerprint, storyProgram(notes.slice(0, -1), end).fingerprint);
  assert.equal(storyProgram([], end).tracks.length, 0);
  assert.equal(storyProgram([entry(3, "Смотрю на небо.")], end).tracks[0].key, "life");
  const films = p.tracks.map((_, i) => storyEpisode({ ...p, tracks: p.tracks.slice(i) }));
  assert.equal(new Set(films.map((f) => f.fingerprint)).size, 3);
  assert.deepEqual(
    films.map((f) => f.scenes[0].program!.tracks.length),
    [3, 2, 1],
  );
  const book = buildStoryBook({ items: notes, missions: [] }, end, end, null, [
    {
      id: randomUUID(),
      kind: "documentary",
      status: "ready",
      title: "Утро",
      fingerprint: films[1].fingerprint,
      skipped: 0,
      end,
    },
  ]);
  assert.equal(book.series.tracks[1].job?.title, "Утро");
  assert.equal(book.documentary.job, undefined);
  assert.equal(JSON.stringify(book.series).includes("pool"), false);
});

test("only verbatim evidence may be used, planned tasks do not become completed facts", () => {
  assert.equal(grounded("Я сделал сто шагов.", "Я сделал два шага."), false);
  assert.equal(grounded("Я сделал два шага.", "Я сделал два шага."), true);
  assert.equal(grounded("Написал книгу.", "Задача. Написал книгу."), false);
  assert.equal(grounded(42, "Она заметила луну."), false);
});

test("the illustration pass accepts only object descriptions for missing scenes", () => {
  assert.deepEqual(
    validBriefs(
      [2, 3],
      [
        { id: 1, subject: "a different image" },
        { id: 2, subject: "a brass key on oak" },
        { id: 2, subject: "an unrelated item" },
        { id: 3, subject: "описание по-русски" },
        { id: 4, subject: "../../arbitrary-path" },
      ],
    ),
    [{ index: 2, description: "a brass key on oak" }],
  );
  assert.deepEqual(validBriefs([3], null), []);
  assert.doesNotMatch(stillSubject("a sign with letters above a storefront"), /sign|letter/iu);
  assert.match(stillSubject("printed label on steel"), /steel/iu);
  assert.equal(stillSubject("a brass key on oak"), "a brass key on oak");
});

test("repeated subjects get distinct camera directions without changing the underlying event", () => {
  const notes = Array.from({ length: 6 }, (_, i) => ({ index: i + 1, description: "an old station clock" }));
  const frames = shotVariations(notes);
  assert.equal(frames[0].variation, "");
  assert.notEqual(frames[1].variation, frames[2].variation);
  assert.equal(new Set(frames.map(f => f.repeat)).size, notes.length);
  assert(frames.every(f => f.description === notes[0].description));
  assert.deepEqual(shotVariations(notes), frames);
});

test("local director survives missing tools and preserves dates, real audio and owner references", async () => {
  const items = notes.map((n) => ({ ...n, mime: "audio/ogg" }));
  const p = storyProgram(items, end);
  const sets = [];
  for (const topic of p.tracks) {
    const result = await directDocumentary({ ...p, tracks: [topic] }, ".", {});
    assert(!result.ai);
    assert(result.warnings.length);
    const body = result.scenes.slice(1, -1);
    assert(body.length > 1 && body.length <= 18);
    const days = body.map((s) => s.dayNo!);
    assert.deepEqual(
      days,
      days.slice().sort((a, b) => a - b),
    );
    assert(
      body.every((s) => s.media?.id === items[s.dayNo! - 1].id && items[s.dayNo! - 1].text.includes(s.text)),
    );
    sets.push(days.join(","));
  }
  assert.equal(new Set(sets).size, 3);
});

test("a documentary with generated cover decodes and AAC packets remain contiguous across cuts", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "series-test-"));
  const run = promisify(execFile);
  try {
    const picture = await run(
      "ffmpeg",
      [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=red:s=320x568",
        "-frames:v",
        "1",
        "-f",
        "image2pipe",
        "-c:v",
        "mjpeg",
        "-",
      ],
      { encoding: "buffer" },
    );
    const synth = async (dir: string) => {
      await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=404:d=1", "speech.wav"], {
        cwd: dir,
      });
      return { duration: 1, speed: 1, cues: [] };
    };
    const text = "Тихий вечер.";
    const result = await renderStory(
      [
        {
          label: "Кинодневник",
          text,
          detail: "Начало",
          direction: "life",
          cut: { voice: "Pavel", music: false, edits: [{ index: 0, text, start: 0 }] },
        },
        { label: "Лето", text, detail: "Вечер", illustrated: true, dayNo: 8 },
        { label: "Итог", text, detail: "Лето" },
      ],
      async () => {
        throw new Error("Generated frames must not request personal media");
      },
      { narrate: synth, soundtrack: async () => "" },
      { tools: {}, frames: new Map([[1, picture.stdout]]) },
    );
    assert.equal(result.skipped, 0);
    const path = join(cwd, "film.mp4");
    await writeFile(path, result.bytes);
    const { stdout } = await run("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "a",
      "-show_entries",
      "packet=duration_time",
      "-of",
      "json",
      path,
    ]);
    const packets = JSON.parse(stdout).packets as { duration_time: string }[];
    assert(packets.length > 500 && packets.every((p) => Number(p.duration_time) < 0.03));
    await run("ffmpeg", ["-v", "error", "-xerror", "-i", path, "-f", "null", "-"]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
