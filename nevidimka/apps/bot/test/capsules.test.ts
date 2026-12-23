import assert from "node:assert/strict";
import { test } from "node:test";
import { GrammyError } from "grammy";
import { runCapsuleJob } from "../src/jobs/capsules.js";

const key = { userId: "owner", id: "capsule" };
type Notices = NonNullable<Parameters<typeof runCapsuleJob>[1]>;

async function run(telegramId: string, failure?: unknown, base = "https://mini.example/path?test=1") {
  const sent: unknown[][] = [];
  const finished: Parameters<Notices["finish"]>[] = [];
  const bot = { api: { async sendMessage(...args: unknown[]) {
    sent.push(args);
    if (failure) throw failure;
  } } } as unknown as Parameters<typeof runCapsuleJob>[0];
  let claimed = false;
  const stub: Notices = {
    list: async () => [key],
    claim: async () => {
      if (claimed) return null;
      claimed = true;
      return { notice: "sending", telegramId, attempts: 2 };
    },
    finish: async (...args) => { finished.push(args); },
  };
  await Promise.all([runCapsuleJob(bot, stub, base), runCapsuleJob(bot, stub, base)]);
  return { sent, finished };
}

test("два запуска отправляют одно приватное уведомление без идентификаторов и письма", async () => {
  const { sent, finished } = await run("12345");
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], "12345");
  assert.match(String(sent[0][1]), /из прошлого/);
  assert.doesNotMatch(String(sent[0][1]), /owner|capsule/);
  assert.deepEqual(JSON.parse(JSON.stringify(sent[0][2])), {
    protect_content: true,
    reply_markup: { inline_keyboard: [[{ text: "Открыть капсулы", web_app: { url: "https://mini.example/capsules" } }]] },
  });
  assert.deepEqual(finished, [[key, 2, "sent", 0]]);
});

test("группа, канал и невалидный адрес исключены из доставки", async () => {
  for (const invalid of ["-100123", "@channel", "0", "123abc"]) {
    const result = await run(invalid);
    assert.equal(result.sent.length, 0);
    assert.equal(result.finished[0][2], "failed");
  }
  const { sent } = await run("123", undefined, "http://mini.example/");
  assert.deepEqual(sent[0][2], { protect_content: true, reply_markup: undefined });
});

test("429 учитывает retry_after, отказ 403 окончательный, при тайм-ауте нет слепого повтора", async () => {
  const error = (code: number) => new GrammyError("test", {
    ok: false, error_code: code, description: "test", parameters: { retry_after: 300 },
  }, "sendMessage", {});
  assert.deepEqual((await run("123", error(429))).finished, [[key, 2, "retry", 300]]);
  assert.equal((await run("123", error(503))).finished[0][2], "retry");
  assert.equal((await run("123", error(403))).finished[0][2], "failed");
  assert.equal((await run("123", new Error("timeout"))).finished[0][2], "uncertain");
});
