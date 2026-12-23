import assert from "node:assert/strict";
import test from "node:test";
import { draftLines, example, matchShots, shortStory, wordCount } from "../src/lib/reelPlan";

test("a personal script keeps chronology, negation and only selected facts", () => {
  const lines = draftLines(["До парка не добежал.\nЗавтра попробую снова.", "До парка не добежал!"], "День 1");
  assert.deepEqual(lines, ["День 1.", "До парка не добежал.", "Завтра попробую снова."]);
  assert.deepEqual(draftLines([], ""), []);
});

test("a condensed story preserves the opening, the setback and the outcome", () => {
  const lines = [
    "Пора выходить.",
    ...Array.from({ length: 35 }, (_, i) => "Видел дом номер " + String.fromCharCode(1072 + i) + "."),
    "Было трудно.",
    "Я смог дойти до парка.",
  ];
  const story = shortStory(lines);
  assert.ok(wordCount(story.join(" ")) <= 105);
  assert.ok(story.length <= 24);
  assert.equal(story[0], lines[0]);
  assert.ok(story.includes("Было трудно."));
  assert.equal(story.at(-1), lines.at(-1));
  assert.deepEqual(
    lines.filter((line) => story.includes(line)),
    story,
  );
});

test("assign matching scenes and rotate unlabelled clips", () => {
  const plan = matchShots(
    ["Открыл дневник.", "Мимо пробежала такса.", "Поставил телефон на зарядку."],
    ["Смартфон", "Собака", "Блокнот"],
  );
  assert.deepEqual(
    plan.map((s) => s.shot),
    [2, 1, 0],
  );
  assert.deepEqual(
    matchShots(["А", "Б", "В"], ["1", "2"]).map((s) => s.shot),
    [0, 1, 0],
  );
});

test("the demo fits the renderer and uses all eight frames", () => {
  assert.equal(example.length, 17);
  assert.deepEqual([...new Set(example.map((s) => s.shot))].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(wordCount(example.map((s) => s.text).join(" ")) < 105);
});
