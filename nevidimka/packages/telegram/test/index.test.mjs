import assert from "node:assert/strict";
import { test } from "node:test";
import { getMe, sendStudioMedia, verifyChannelAccess } from "../dist/index.js";

test("channel access requires explicit posting rights for both the bot and the signed-in user", async (t) => {
  const admin = { status: "administrator", can_post_messages: true };
  const roles = new Map([[1, admin], [123, { status: "creator" }]]);
  const request = t.mock.method(globalThis, "fetch", async (_url, opts) => {
    const { user_id } = JSON.parse(opts.body);
    return Response.json({ ok: true, result: user_id ? roles.get(user_id) : { id: 1 } });
  });
  const verify = (id = "123") => verifyChannelAccess("@test", id, { TELEGRAM_BOT_TOKEN: "test" });
  assert.equal(await verify("123.5"), false);
  assert.equal(request.mock.callCount(), 0);
  assert.equal(await verify(), true);
  for (const id of [123, 1]) {
    for (const role of [{ status: "member" }, { status: "administrator" }, { ...admin, can_post_messages: false }]) {
      roles.set(id, role);
      assert.equal(await verify(), false);
    }
    roles.set(id, admin);
  }
  assert.equal(await verify(), true);
});

test("studio sends plain captions with the approved media and requires a message receipt", async (t) => {
  const opts = { botToken: "test", apiBaseUrl: "http://localhost" };
  const bytes = Buffer.from([0, 255, 78]);
  let receipt = 42;
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, result: { message_id: receipt } }));
  for (const [mime, key, method] of [["image/jpeg", "photo", "sendPhoto"], ["video/mp4", "video", "sendVideo"]]) {
    assert.equal((await sendStudioMedia(opts, "@test", bytes, mime, "<a>")).messageId, 42);
    const [url, { body }] = request.mock.calls.at(-1).arguments;
    assert.ok(url.endsWith("/" + method));
    assert.equal(body.get("chat_id"), "@test");
    assert.equal(body.get("caption"), "<a>");
    assert.equal(body.has("parse_mode"), false);
    assert.equal(body.get(key).type, mime);
    assert.deepEqual(Buffer.from(await body.get(key).arrayBuffer()), bytes);
  }
  receipt = undefined;
  await assert.rejects(sendStudioMedia(opts, "@test", bytes, "image/jpeg", ""), /did not confirm/);
});

test("Telegram resolves blank base URLs and prefers the configured non-empty override", async (t) => {
  const previousBaseUrl = process.env.TELEGRAM_API_BASE_URL;
  t.after(() => {
    if (previousBaseUrl === undefined) delete process.env.TELEGRAM_API_BASE_URL;
    else process.env.TELEGRAM_API_BASE_URL = previousBaseUrl;
  });
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ok: true, result: { id: 123 } }),
  );

  process.env.TELEGRAM_API_BASE_URL = "   ";
  await getMe({ botToken: "test-token" });
  assert.equal(fetch.mock.calls[0].arguments[0], "https://api.telegram.org/bottest-token/getMe");

  process.env.TELEGRAM_API_BASE_URL = "http://localhost:1234/";
  await getMe({ botToken: "test-token", apiBaseUrl: "" });
  assert.equal(fetch.mock.calls[1].arguments[0], "http://localhost:1234/bottest-token/getMe");

  await getMe({ botToken: "test-token", apiBaseUrl: " http://localhost:4321/mock/ " });
  assert.equal(fetch.mock.calls[2].arguments[0], "http://localhost:4321/mock/bottest-token/getMe");
});
