import assert from "node:assert/strict";
import { test } from "node:test";
import { PROFILE_MAP_CATEGORIES } from "@nevidimka/db";
import { json, readBody, readFact, readRef, readSources, stale } from "../src/app/api/profile-map/common.js";
import { topics } from "../src/app/profile-map/model.js";

const ref = { id: "71d167d3-93bc-4722-bedd-6a6d20a6dccc", revision: 1 };
const fact = { category: "learning", text: "Пробую сам" };

test("восемь тем доступны для ручных записей, неверные темы и тексты не принимаются", () => {
  assert.equal(PROFILE_MAP_CATEGORIES.length, 8);
  assert.deepEqual(Object.keys(topics), [...PROFILE_MAP_CATEGORIES]);
  for (const category of PROFILE_MAP_CATEGORIES) {
    assert.deepEqual(readFact({ category, text: "  Пробую сам " }), { ...fact, category });
  }
  for (const text of [false, null, 0, {}, [], " \n", "a\0b", "а".repeat(601)]) {
    assert.equal(readFact({ ...fact, text }), null);
  }
  assert.equal(readFact({ ...fact, category: "__proto__" }), null);
  assert.ok(readFact({ ...fact, text: "а".repeat(600) }));
});

test("в выборке допустимы только уникальные ссылки с целой версией", () => {
  assert.deepEqual(readRef({ ...fact, ...ref }), ref);
  assert.deepEqual(readSources([ref]), [ref]);
  for (const invalid of [null, [null], [], [ref, ref], [ref, { ...ref, revision: 2 }],
    [{ ...ref, text: "Подмена" }], [{ ...ref, id: "abc" }], [{ ...ref, revision: 0 }],
    [{ ...ref, revision: 1.5 }], [{ ...ref, revision: "1" }]]) {
    assert.equal(readSources(invalid), null);
  }
  const refs = Array.from({ length: 9 }, (_, n) => ({ ...ref, id: ref.id.slice(0, -1) + n }));
  assert.equal(readSources(refs.slice(0, 8))?.length, 8);
  assert.equal(readSources(refs), null);
});

test("нельзя прислать владельца, происхождение, историю или произвольный контекст", async () => {
  const read = (body: string) => readBody(new Request("https://example.test/api/profile-map", {
    method: "POST", body, headers: { "content-type": "application/json" },
  }), ["category", "text", "sources"]);
  assert.deepEqual(await read(JSON.stringify(fact)), fact);
  for (const key of ["userId", "origin", "history", "prompt", "revision"]) {
    assert.equal(await read(JSON.stringify({ ...fact, [key]: "unexpected" })), null);
  }
  assert.equal(await read("["), null);
  assert.equal(await read("[]"), null);
});

test("личные данные не кэшируются, конфликт не раскрывает владельца записи", async () => {
  assert.equal(json({ entries: [] }).headers.get("Cache-Control"), "private, no-store");
  const response = stale();
  assert.equal(response.status, 409);
  assert.deepEqual(Object.keys(await response.json()).sort(), ["code", "message"]);
});
