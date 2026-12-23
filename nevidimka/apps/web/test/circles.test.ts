import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { circleCommand, circleId, readCommand } from "../src/app/api/circles/command.js";

const roomId = randomUUID();
const memberId = randomUUID();
const activityId = randomUUID();
const code = "a".repeat(43);

test("комнаты требуют согласия и не принимают чужие идентификаторы аккаунта", () => {
  const join = { action: "join", code, nickname: "Маяк" };
  assert.equal(circleCommand(join), null);
  assert.equal(circleCommand({ ...join, consent: "true" }), null);
  assert.equal(circleCommand({ ...join, consent: true, userId: memberId }), null);
  assert.deepEqual(circleCommand({ ...join, consent: true }), { ...join, consent: true });
  assert.deepEqual(circleCommand({ action: "preview", code }), { action: "preview", code });
  for (const invalid of [null, 42, code + "a", code.slice(1), code.slice(1) + "+"]) {
    assert.equal(circleCommand({ action: "preview", code: invalid }), null);
  }
  const create = { action: "create", title: " Комната ", nickname: " Маяк ", consent: true };
  assert.deepEqual(circleCommand(create), { ...create, title: "Комната", nickname: "Маяк" });
  for (const nickname of [" ", "\0", "\u202Eдруг", "х".repeat(25), false]) {
    assert.equal(circleCommand({ ...create, nickname }), null);
  }
  assert.equal(circleCommand({ ...create, title: "я".repeat(49) }), null);
  assert.equal(circleCommand({ ...create, consent: false }), null);
});

test("границы цели, приглашённый напарник и разрешённые уроки", () => {
  assert.ok(circleId(roomId));
  assert.equal(circleId(roomId + "'"), false);
  const goal = { action: "start", kind: "goal", roomId, title: "Глава", target: 1 };
  for (const target of [0, -1, 2.5, 101, "2", NaN, null]) {
    assert.equal(circleCommand({ ...goal, target }), null);
  }
  assert.deepEqual(circleCommand(goal), goal);
  assert.equal(circleCommand({ ...goal, memberId }), null);
  const pair = { ...goal, kind: "pair", target: 100, memberId };
  assert.deepEqual(circleCommand(pair), pair);
  assert.equal(circleCommand({ ...pair, memberId: "" }), null);
  assert.equal(circleCommand({ ...pair, accepted: true }), null);
  const lesson = { action: "start", roomId, kind: "lesson", lesson: "retry" };
  assert.deepEqual(circleCommand(lesson), lesson);
  assert.equal(circleCommand({ ...lesson, lesson: "https://example.org" }), null);
  assert.equal(circleCommand({ ...lesson, answers: [] }), null);
});

test("контроль доступа и необратимые действия требуют точного набора полей", () => {
  for (const cmd of [
    { action: "close", roomId }, { action: "leave", roomId },
    { action: "remove", roomId, memberId }, { action: "discard", activityId, roomId },
  ]) {
    assert.equal(circleCommand(cmd), null);
    assert.equal(circleCommand({ ...cmd, confirmed: 1 }), null);
    assert.deepEqual(circleCommand({ ...cmd, confirmed: true }), { ...cmd, confirmed: true });
  }
  for (const cmd of [
    { action: "invite", roomId }, { action: "revoke", roomId }, { action: "avatar", roomId, avatar: null },
    { action: "visit", roomId, memberId }, { action: "step", roomId, activityId },
    { action: "accept", roomId, activityId }, { action: "gift", roomId, memberId, activityId, gift: "star" },
  ]) {
    assert.deepEqual(circleCommand(cmd), cmd);
    assert.equal(circleCommand({ ...cmd, actorId: memberId }), null);
  }
  assert.equal(circleCommand({ action: "step", roomId, activityId, steps: 100 }), null);
  assert.equal(circleCommand({ action: "gift", roomId, memberId, activityId, gift: "money" }), null);
});

test("потоковый разбор JSON ограничивает размер тела независимо от Content-Length", async () => {
  const request = (body: string, mime = "application/json") =>
    new Request("https://example.test/api/circles", { method: "POST", body, headers: { "Content-Type": mime } });
  const valid = JSON.stringify({ action: "preview", code });
  assert.deepEqual(await readCommand(request(valid, "application/json; charset=utf-8")), JSON.parse(valid));
  assert.equal(await readCommand(request(valid, "text/plain")), null);
  assert.equal(await readCommand(request(valid + " ".repeat(2048))), null);
  for (const raw of ["{", "null", "[]", "1", "false"]) assert.equal(await readCommand(request(raw)), null);
});
