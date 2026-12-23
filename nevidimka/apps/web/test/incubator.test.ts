import assert from "node:assert/strict";
import { test } from "node:test";
import { AiRateLimitExceededError, parseIncubatorAnalysis } from "@nevidimka/ai";
import { incubatorAction } from "../src/app/api/ideas/incubator/actions.js";

const userId = "00000000-0000-4000-8000-000000000001";
const ideaId = "00000000-0000-4000-8000-000000000002";
const reviewId = "00000000-0000-4000-8000-000000000003";
const analyze = { action: "analyze", ideaId };
const plan = { action: "plan", ideaId, reviewId, indexes: [0, 1] };
const text = "Игра о Вологде";
const analysis = {
  category: "Игры" as const, title: text, goal: "Проверить, узнаваем ли город по звукам",
  options: [{ approach: "Аудиоквест", tradeoff: "Нужны записи" }, { approach: "Викторина", tradeoff: "Быстрый тест" }],
  risks: [{ problem: "Слишком сложно", mitigation: "Проверить на знакомых" }],
  resources: { time: "Неделя", budget: "0 ₽", needs: "Телефон" },
  stages: [{ action: "Исследовать", outcome: "Карта" }, { action: "Протестировать", outcome: "Обратная связь" }],
  tasks: [{ title: "Выбрать улицу", minutes: 10 }, { title: "Записать три звука", minutes: 30 }],
};
const review = { reviewId, analysis, planned: {} };
type Services = Parameters<typeof incubatorAction>[2];

function run(body: unknown, overrides: Partial<Services> = {}) {
  const unexpected = async (): Promise<never> => assert.fail("unexpected service call");
  return incubatorAction(userId, body, {
    getUserById: unexpected, planIncubatorTasks: unexpected, saveIncubatorIdea: unexpected,
    analyzeIncubatorIdea: unexpected, claimIncubatorReview: unexpected, finishIncubatorReview: unexpected,
    ...overrides,
  });
}

test("Инкубатор проверяет структуру разбора, минуты и разные задачи", () => {
  assert.deepEqual(parseIncubatorAnalysis("```json\n" + JSON.stringify(analysis) + "\n```"), analysis);
  for (const bad of [
    { resources: null }, { risks: [] }, { stages: [] }, { category: "Пример" },
    { tasks: [analysis.tasks[0], { title: "  Выбрать   УЛИЦУ ", minutes: 15 }] },
    { tasks: [analysis.tasks[0], { title: "Идти", minutes: -5 }] },
    { tasks: [{ title: " ", minutes: 5 }, analysis.tasks[1]] },
  ]) assert.throws(() => parseIncubatorAnalysis(JSON.stringify({ ...analysis, ...bad })));
});

test("Инкубатор отклоняет подмену автора, разбора, выводов и индексов", async () => {
  for (const value of [
    null, [], { action: "save", text: 1 }, { action: "save", text: " " },
    { action: "save", text: "Я".repeat(2001) }, { action: "save", text: "\0" },
    { ...analyze, ideaId: "x" }, { ...analyze, userId }, { ...plan, reviewId: "" },
    { ...plan, tasks: analysis.tasks }, { ...plan, indexes: [] }, { ...plan, indexes: [0, 0] },
    { ...plan, indexes: [0.5] }, { ...plan, indexes: [-1] }, { ...plan, indexes: [3] },
  ]) assert.equal((await run(value)).status, 400);
});

test("Сохранение без AI и повторный просмотр без переноса задач", async () => {
  const saved = await run({ action: "save", text: " " + text + " " }, {
    async saveIncubatorIdea(owner, value) {
      assert.deepEqual([owner, value], [userId, text]);
      return { created: true, idea: { id: ideaId, userId, text, status: "inbox", createdAt: "" } };
    },
  });
  assert.equal(saved.status, 200);
  const existing = await run(analyze, { claimIncubatorReview: async () => ({ state: "ready", review }) });
  assert.deepEqual(existing.body, { review });
  for (const state of ["unavailable", "busy"] as const) {
    const res = await run(analyze, { claimIncubatorReview: async () => ({ state }) });
    assert.equal(res.status, state === "busy" ? 409 : 404);
  }
});

const claimIncubatorReview: Services["claimIncubatorReview"] = async (owner, id) => {
  assert.deepEqual([owner, id], [userId, ideaId]);
  return { state: "claimed", reviewId, text };
};

test("Только собственный текст отправляется на разбор, до подтверждения задач нет", async () => {
  const result = await run(analyze, {
    claimIncubatorReview,
    async analyzeIncubatorIdea(owner, value) {
      assert.deepEqual([owner, value], [userId, text]);
      return analysis;
    },
    async finishIncubatorReview(...args) {
      assert.deepEqual(args, [userId, ideaId, reviewId, analysis]);
      return review;
    },
  });
  assert.deepEqual(result, { status: 200, body: { review } });
});

test("Ошибка AI освобождает попытку и не раскрывает внутренний текст", async () => {
  for (const err of [new Error("sensitive"), new AiRateLimitExceededError(60, 40)]) {
    let released = false;
    const result = await run(analyze, {
      claimIncubatorReview,
      async analyzeIncubatorIdea() { throw err; },
      async finishIncubatorReview(...args) {
        assert.deepEqual(args, [userId, ideaId, reviewId, null]);
        released = true;
        return null;
      },
    });
    assert.equal(released, true);
    assert.equal(result.status, err instanceof AiRateLimitExceededError ? 429 : 503);
    assert.doesNotMatch(JSON.stringify(result), /sensitive/);
  }
});

test("Перенос использует день пользователя и требует готового плана", async () => {
  const timezone = "Pacific/Kiritimati";
  const getUserById: Services["getUserById"] = async () => ({
    id: userId, timezone, day0Date: "2026-01-01", programLength: 180, telegramId: "0", createdAt: "",
  });
  const res = await run(plan, { getUserById, planIncubatorTasks: async () => ({ state: "plan_required" }) });
  assert.equal(res.status, 409);
  const result = await run(plan, {
    getUserById,
    async planIncubatorTasks(...args) {
      const date = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
      assert.deepEqual(args, [userId, ideaId, reviewId, [0, 1], date]);
      return { state: "ready", added: 1, planned: { 0: date, 1: date } };
    },
  });
  assert.equal(result.status, 200);
});
