import assert from "node:assert/strict";
import { test } from "node:test";
import { AiResponseParseError } from "../src/client.js";
import { AiRateLimitExceededError } from "../src/rateLimit.js";
import { suggestProfileMap } from "../src/profile-map.js";

const fact = { category: "decisions", text: "Решила перенести занятия на утро" } as const;
const suggestion = { category: "productivity", text: "Мне удобно учиться утром", reason: "Вы выбрали утро", sources: [1] };
const usage = { tokensIn: 12, tokensOut: 18, costUsd: 0.0001 };

function mockRole(output: unknown) {
  const logs: unknown[] = [];
  const requests: unknown[] = [];
  const deps: NonNullable<Parameters<typeof suggestProfileMap>[2]> = {
    callRole: async ({ input, userId }) => {
      requests.push({ input, userId });
      if (output instanceof Error) throw output;
      return { raw: JSON.stringify(output), ...usage };
    },
    logAiCall: async (data) => {
      logs.push(data);
      return { ...data, id: "log", createdAt: "2026-12-18T15:00:00Z" };
    },
  };
  return { deps, logs, requests };
}

test("карта передаёт модели только выбранные факты и записывает только метаданные расхода", async () => {
  const { deps, logs, requests } = mockRole({ suggestion });
  assert.deepEqual(await suggestProfileMap("owner", [fact], deps), suggestion);
  assert.deepEqual(requests, [{ userId: "owner", input: { facts: [fact] } }]);
  assert.deepEqual(logs, [{
    userId: "owner", role: "behavior_analyst", input: { feature: "profile-map", count: 1 },
    output: { status: "preview" }, ...usage,
  }]);
});

test("нет оснований для вывода — нет вымышленной подсказки", async () => {
  const { deps, logs } = mockRole({ suggestion: null });
  assert.equal(await suggestProfileMap("owner", [fact], deps), null);
  assert.equal(logs.length, 1);
});

test("чужие поля, пустой выбор и лишние записи отклоняются до обращения к AI", async () => {
  const { deps, requests } = mockRole({ suggestion });
  const withId = { ...fact, userId: "private" };
  for (const items of [[], [withId], Array(9).fill(fact)]) {
    await assert.rejects(suggestProfileMap("owner", items, deps));
  }
  assert.deepEqual(requests, []);
});

test("ошибочные номера, категории и оборванный ответ учитываются без текста в журнале", async () => {
  for (const output of [
    ...[{ sources: [2] }, { sources: [1, 1] }, { sources: [] }, { category: "other" }, { text: " " },
      { text: "а".repeat(601) }].map((patch) => ({ suggestion: { ...suggestion, ...patch } })),
    new AiResponseParseError("incomplete", { raw: fact.text, ...usage }),
  ]) {
    const { deps, logs } = mockRole(output);
    await assert.rejects(suggestProfileMap("owner", [fact], deps), /Invalid profile map response/);
    assert.deepEqual(logs, [{
      userId: "owner", role: "behavior_analyst", input: { feature: "profile-map", count: 1 },
      output: { status: "invalid" }, ...usage,
    }]);
  }
});

test("превышение лимита остаётся различимым и не учитывается как генерация", async () => {
  const { deps, logs } = mockRole(new AiRateLimitExceededError(60, 40));
  await assert.rejects(suggestProfileMap("owner", [fact], deps), AiRateLimitExceededError);
  assert.deepEqual(logs, []);
});
