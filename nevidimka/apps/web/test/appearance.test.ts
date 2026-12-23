import { test } from "node:test";
import assert from "node:assert/strict";
import { appearanceKey, defaults, phaseFor, readAppearance } from "../src/lib/appearance.js";

test("appearance: invalid or old preferences fall back without losing valid choices", () => {
  for (const raw of [null, "", "{", "null", '{"theme":"unknown"}']) {
    assert.deepEqual(readAppearance(raw), defaults);
  }
  assert.deepEqual(readAppearance('{"theme":"live","time":"winter","weather":"fog","animate":false}'),
    { theme: "live", time: "auto", weather: "snow", animate: false });
  for (const theme of ["light", "premium", "live"]) {
    const value = { theme, time: "dusk", weather: "rain", animate: false };
    assert.deepEqual(readAppearance(JSON.stringify(value)), value);
  }
});

test("appearance: local account namespaces are distinct from each other and device fallback", () => {
  assert.notEqual(appearanceKey(124), appearanceKey(125));
  assert.notEqual(appearanceKey(124), appearanceKey());
  assert.equal(appearanceKey(-1), appearanceKey());
});

test("appearance: Live uses local hours unless a phase was selected", () => {
  const live = { ...defaults, theme: "live" as const };
  assert.deepEqual([0, 5, 6, 10, 11, 16, 17, 21, 22, 23].map(hour => phaseFor(live, hour)),
    ["night", "night", "dawn", "dawn", "day", "day", "dusk", "dusk", "night", "night"]);
  assert.equal(phaseFor({ ...live, time: "night" }, 12), "night");
  assert.equal(phaseFor({ ...live, theme: "light" }, 12), "dawn");
  assert.equal(phaseFor(defaults, 12), "night");
});
