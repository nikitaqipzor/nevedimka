import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { applyStoryCut, buildStoryBook, makeStoryFilm, type StoryItem } from "@nevidimka/db";
import { parseDirection } from "../src/app/api/story/exports/director";

const item = (day: number, text: string, mime: string | null = null): StoryItem => ({
  id: randomUUID(), day: new Date(Date.UTC(2026, 0, day)).toISOString().slice(0, 10),
  source: "entry", text, mime, missionId: null, status: null,
});
const end = "2026-06-29";
const items = [item(1, "Иду до остановки.", "image/jpeg"), item(50, "Снова пробую.", "audio/webm"),
  item(180, "Впервые прошёл 5 км.", "video/mp4")];
const film = makeStoryFilm(items, end, "documentary");
const original = film.scenes[0].cut!;

test("a turning point wins over routine snapshots in its time window", () => {
  const period = Array.from({ length: 180 }, (_, i) => item(i + 1, "Моя тренировка.", "image/jpeg"));
  period[76] = item(77, "Обычное утро. Впервые получилось пробежать круг без остановки!");
  const movie = makeStoryFilm(period, end, "documentary");
  const turning = movie.scenes.find(scene => scene.dayNo === 77);
  assert.match(turning!.label, /Прорыв/);
  assert.match(turning!.text, /Впервые/);
  assert.equal(movie.scenes.at(-2)?.dayNo, 180);
});

test("an edit reuses only authorized media, supports cuts and offsets, and changes the version", () => {
  const cut = { music: false, voice: "Pavel", edits: [
    { index: 2, start: 3, text: "Финиш.", media: { id: randomUUID() } },
    { index: 0, start: 0, text: "Вот с чего всё начиналось." },
  ] };
  const result = applyStoryCut(film, cut)!;
  assert.equal(result.scenes.length, 4);
  assert.equal(result.scenes[1].media?.id, items[2].id);
  assert.equal(result.scenes[1].start, 3);
  assert.equal(result.scenes[2].media?.id, items[0].id);
  assert.equal(result.scenes[0].cut?.music, false);
  const proposal = parseDirection(result, JSON.stringify({ scenes: [
    { index: 0, text: "Финал." }, { index: 1, text: "Первый шаг." },
  ] }));
  assert.deepEqual(proposal?.map(e => [e.index, e.start]), [[2, 3], [0, 0]]);
  assert.notEqual(result.fingerprint, film.fingerprint);
  assert.equal(applyStoryCut(film, cut)?.fingerprint, result.fingerprint);
  assert.equal(applyStoryCut(film, original)?.fingerprint, film.fingerprint);
  const book = buildStoryBook({ items, missions: [] }, end, end, null, [{
    id: randomUUID(), kind: "documentary", end, fingerprint: result.fingerprint, cut: result.scenes[0].cut,
    status: "ready", skipped: 0, warnings: ["test"],
  }]);
  assert.equal(book.documentary.cut?.voice, "Pavel");
  assert.equal(book.documentary.job?.warnings?.[0], "test");
  assert.equal(book.month.job, undefined);
});

test("rejects unknown indexes, duplicate sources, invalid timing, overlong text and injected settings", () => {
  const base = original.edits[0];
  for (const invalid of [null, {}, { ...original, voice: "custom" }, { ...original, music: 1 },
    { ...original, edits: [base, base] }, { ...original, edits: [] },
    ...[{ index: -1 }, { index: 3 }, { index: 1, start: -1 }, { start: 2 }, { index: 1, start: 0.1 },
      { text: " " }, { text: "aa\0bb" }, { text: "x".repeat(121) }].map(change =>
      ({ ...original, edits: [{ ...base, ...change }] }))]) {
    assert.equal(applyStoryCut(film, invalid), null);
  }
});

test("AI can propose a shorter chronology but cannot inject an attachment, a new number or reorder dates", () => {
  const parse = (scenes: unknown[]) => parseDirection(film, JSON.stringify({ scenes }));
  const [start, middle, finish] = original.edits;
  assert.deepEqual(parse([{ ...start, url: "external" }, finish]), [start, finish]);
  for (const invalid of [[middle, finish], [start, middle], [start, middle, middle, finish],
    [start, { ...finish, text: "Прошёл 30 км." }], [start, { ...finish, text: "" }], []]) {
    assert.equal(parse(invalid), null);
  }
});
