import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import pg from "pg";
import { closePool, withUserContext } from "../src/client.js";
import {
  claimIncubatorReview, finishIncubatorReview, listIncubatorReviews, planIncubatorTasks,
  saveIncubatorIdea, type IncubatorAnalysis,
} from "../src/incubator.js";
import {
  createMission, getOrCreateTodayPlan, listInboxIdeas, listTasksForPlan, savePlannedTasks,
} from "../src/repository.js";

const analysis: IncubatorAnalysis = {
  title: "Набросок", category: "Творчество", goal: "Проверить композицию",
  options: [{ approach: "Тушь", tradeoff: "Трудно исправлять" }, { approach: "Карандаш", tradeoff: "Понадобится ластик" }],
  risks: [{ problem: "Мало времени", mitigation: "Таймер" }],
  resources: { time: "Час", budget: "0", needs: "Бумага" },
  stages: [{ action: "Выбрать ракурс", outcome: "Фото" }, { action: "Зарисовать", outcome: "Эскиз" }],
  tasks: [
    { title: "Найти референсы", minutes: 10 },
    { title: "Сделать набросок", minutes: 25 },
    { title: "Выбрать палитру", minutes: 15 },
  ],
};

test("Инкубатор под RLS сохраняет задачи при конкурирующих запросах и повторной отправке", async () => {
  const adminUrl = process.env.DATABASE_URL;
  assert.ok(adminUrl, "Нужен изолированный тестовый PostgreSQL");
  const suffix = randomUUID().replaceAll("-", "");
  const name = "incubator_test_" + suffix;
  const role = "incubator_role_" + suffix;
  const url = new URL(adminUrl);
  url.pathname = "/" + name;
  const admin = new pg.Client({ connectionString: adminUrl });
  const fixtures = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  let created = false;
  let granted = false;
  try {
    await admin.query(`create database ${name}`);
    created = true;
    await fixtures.connect();
    const dir = join(import.meta.dirname, "..", "migrations");
    for (const file of readdirSync(dir).filter(f => f.endsWith(".sql")).sort()) {
      await fixtures.query(readFileSync(join(dir, file), "utf8"));
    }
    await fixtures.query(`create role ${role} nologin nosuperuser nobypassrls`);
    granted = true;
    await fixtures.query(`grant usage on schema public to ${role};
      grant select, insert, update on all tables in schema public to ${role}`);
    const { rows: [a, b] } = await fixtures.query<{ id: string }>(
      "insert into users (telegram_id) values ('incubator-a'), ('incubator-b') returning id"
    );
    url.searchParams.set("options", "-c role=" + role);
    process.env.DATABASE_URL = url.toString();

    const save = () => saveIncubatorIdea(a.id, "Набросок");
    const [first, second] = await Promise.all([save(), save()]);
    const id = first.idea.id;
    assert.equal(id, second.idea.id);
    assert.notEqual(first.created, second.created);
    assert.equal((await listInboxIdeas(a.id)).length, 1);
    assert.equal((await claimIncubatorReview(b.id, id)).state, "unavailable");
    await assert.rejects(withUserContext(b.id, c => c.query(
      "insert into idea_incubator (user_id, idea_id) values ($1, $2)", [b.id, id]
    )), { code: "42501" });

    const privateIdea = await saveIncubatorIdea(a.id, "Личная запись");
    await withUserContext(a.id, c => c.query(
      "insert into privacy_flags (user_id, entity_type, entity_id) values ($1,'idea',$2)",
      [a.id, privateIdea.idea.id]
    ));
    assert.equal((await claimIncubatorReview(a.id, privateIdea.idea.id)).state, "unavailable");
    const claim = await claimIncubatorReview(a.id, id);
    assert.equal(claim.state, "claimed");
    assert.equal((await claimIncubatorReview(a.id, id)).state, "busy");
    await finishIncubatorReview(a.id, id, claim.reviewId, null);
    const retry = await claimIncubatorReview(a.id, id);
    assert.equal(retry.state, "claimed");
    assert.equal(await finishIncubatorReview(a.id, id, claim.reviewId, analysis), null);
    const review = await finishIncubatorReview(a.id, id, retry.reviewId, analysis);
    assert.ok(review);
    assert.deepEqual(await listIncubatorReviews(a.id), [id]);
    assert.equal((await claimIncubatorReview(a.id, id)).state, "ready");
    assert.equal(await withUserContext(b.id, async c => (await c.query("select * from idea_incubator")).rowCount), 0);

    const day = "2026-12-18";
    const plan = await getOrCreateTodayPlan(a.id, day, 1);
    const mission = await createMission({ userId: a.id, title: "Рисование", directions: [], commitmentText: "" });
    const transfer = (indexes: number[]) => planIncubatorTasks(a.id, id, review.reviewId, indexes, day);
    assert.equal((await transfer([1])).state, "plan_required");
    assert.equal((await planIncubatorTasks(b.id, id, review.reviewId, [0], day)).state, "unavailable");
    const initial = await savePlannedTasks({
      userId: a.id, dailyPlanId: plan.id, missionId: mission.id, summary: "Сохранить",
      mainTask: { title: "Пленэр" }, additionalTasks: [{ title: "Найти  РЕФЕРЕНСЫ" }],
    });
    const before = await listTasksForPlan(a.id, plan.id);
    assert.equal((await transfer([3])).state, "invalid");
    assert.equal((await transfer([0, 0])).state, "invalid");
    assert.equal((await planIncubatorTasks(a.id, id, randomUUID(), [0], day)).state, "unavailable");
    const results = await Promise.all([transfer([0, 1]), transfer([1, 2])]);
    assert.ok(results.every(r => r.state === "ready"));
    assert.equal(results.reduce((n, r) => n + (r.state === "ready" ? r.added : 0), 0), 2);
    assert.deepEqual(await transfer([0, 1, 2]), { state: "ready", added: 0, planned: { 0: day, 1: day, 2: day } });
    const after = await listTasksForPlan(a.id, plan.id);
    assert.equal(after.length, 4);
    for (const task of before) assert.deepEqual(after.find(t => t.id === task.id), task);
    assert.equal(after.find(t => t.title === "Сделать набросок")?.estimateMinutes, 25);
    assert.deepEqual(after.filter(t => t.isMainTask).map(t => t.id), [initial.task.id]);
    assert.equal((await getOrCreateTodayPlan(a.id, day, 1)).aiSummary, "Сохранить");

    await fixtures.query(readFileSync(join(dir, "down", "018_incubator.sql"), "utf8"));
    assert.deepEqual(await listTasksForPlan(a.id, plan.id), after);
    assert.equal((await listInboxIdeas(a.id)).length, 2);
  } finally {
    await closePool();
    process.env.DATABASE_URL = adminUrl;
    await fixtures.end();
    try {
      if (created) await admin.query(`drop database ${name}`);
      if (granted) await admin.query(`drop role ${role}`);
    } finally {
      await admin.end();
    }
  }
});
