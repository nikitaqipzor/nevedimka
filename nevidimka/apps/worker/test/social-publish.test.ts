import assert from "node:assert/strict";
import { test } from "node:test";
import { publishSocial, SocialPublishError } from "../src/social-publish.js";

function api(...responses: Response[]) {
  const calls: { url: URL; options?: RequestInit }[] = [];
  const request: typeof fetch = async (url, options) => {
    calls.push({ url: new URL(String(url)), options });
    const response = responses.shift();
    assert.ok(response, "unexpected provider request");
    return response;
  };
  return { request, calls, wait: async () => {} };
}

test("Instagram waits for a Reel to be processed before publishing", async () => {
  const transport = api(
    Response.json({ id: "container" }),
    Response.json({ status_code: "IN_PROGRESS" }),
    Response.json({ status_code: "FINISHED" }),
    Response.json({ id: "reel" }),
  );
  assert.equal(await publishSocial({ platform: "instagram", token: "test", accountId: "123", apiVersion: "v25.0" }, {
    text: "Подпись", videoUrl: "https://media.example/clip.mp4?signature=test",
  }, transport), "reel");
  assert.deepEqual(transport.calls.map(({ url }) => url.pathname), ["/v25.0/123/media", "/v25.0/container", "/v25.0/container", "/v25.0/123/media_publish"]);
  assert.equal(new URLSearchParams(String(transport.calls[0]?.options?.body)).get("media_type"), "REELS");
});

test("Threads publishes text through a container", async () => {
  const transport = api(Response.json({ id: "draft" }), Response.json({ id: "thread" }));
  assert.equal(await publishSocial({ platform: "threads", token: "test", accountId: "123" }, { text: "Пробный пост" }, transport), "thread");
  assert.deepEqual(transport.calls.map(({ url }) => url.pathname), ["/v1.0/123/threads", "/v1.0/123/threads_publish"]);
  assert.equal(new URLSearchParams(String(transport.calls[0]?.options?.body)).get("media_type"), "TEXT");
});

test("Instagram and Threads attach JPEG URLs using their image contracts", async () => {
  const url = "https://media.example/test.jpg";
  const instagram = api(Response.json({ id: "draft" }), Response.json({ id: "photo" }));
  assert.equal(await publishSocial({ platform: "instagram", token: "test", accountId: "123", apiVersion: "v27.0" }, {
    text: "Фото", image: { url },
  }, instagram), "photo");
  const caption = new URLSearchParams(String(instagram.calls[0]?.options?.body));
  assert.equal(caption.get("image_url"), url);
  assert.equal(caption.get("media_type"), null);

  const threads = api(Response.json({ id: "draft" }), Response.json({ id: "thread" }));
  assert.equal(await publishSocial({ platform: "threads", token: "test", accountId: "123" }, { text: "Фото", image: { url } }, threads), "thread");
  const form = new URLSearchParams(String(threads.calls[0]?.options?.body));
  assert.equal(form.get("media_type"), "IMAGE");
  assert.equal(form.get("image_url"), url);
  assert.equal(threads.calls[0]?.url.origin, "https://graph.threads.com");
});

test("X uploads JPEG bytes and attaches the returned media ID to the post", async () => {
  const transport = api(Response.json({ data: { id: "media" } }), Response.json({ data: { id: "post" } }, { status: 201 }));
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  assert.equal(await publishSocial({ platform: "x", token: "test" }, { text: "Фото", image: { bytes } }, transport), "post");
  assert.deepEqual(transport.calls.map(({ url }) => url.pathname), ["/2/media/upload", "/2/tweets"]);
  assert.deepEqual(JSON.parse(String(transport.calls[0]?.options?.body)), { media: bytes.toString("base64"), media_category: "tweet_image", media_type: "image/jpeg" });
  assert.deepEqual(JSON.parse(String(transport.calls[1]?.options?.body)), { text: "Фото", media: { media_ids: ["media"] } });
});

test("Instagram Unified Login uses the Facebook Graph host for every Reel request", async () => {
  const transport = api(Response.json({ id: "container" }), Response.json({ status_code: "FINISHED" }), Response.json({ id: "reel" }));
  assert.equal(await publishSocial({ platform: "instagram", token: "test", accountId: "123", apiVersion: "v27.0", loginMode: "unified" }, {
    text: "Тест", videoUrl: "https://media.example/clip.mp4",
  }, transport), "reel");
  assert.equal(transport.calls.length, 3);
  assert.ok(transport.calls.every(({ url }) => url.origin === "https://graph.facebook.com"));
});

test("Threads attaches the approved video and polls its container status", async () => {
  const transport = api(Response.json({ id: "container" }), Response.json({ status: "FINISHED" }), Response.json({ id: "thread" }));
  const videoUrl = "https://media.example/final.mp4?signature=clip";
  assert.equal(await publishSocial({ platform: "threads", token: "test", accountId: "123" }, { text: "Ролик", videoUrl }, transport), "thread");
  const form = new URLSearchParams(String(transport.calls[0]?.options?.body));
  assert.equal(form.get("media_type"), "VIDEO");
  assert.equal(form.get("video_url"), videoUrl);
  assert.equal(transport.calls[1]?.url.searchParams.get("fields"), "status");
});

test("X sends the exact confirmed text with a user token", async () => {
  const transport = api(Response.json({ data: { id: "456" } }, { status: 201 }));
  assert.equal(await publishSocial({ platform: "x", token: "test" }, { text: " Пост " }, transport), "456");
  assert.equal(transport.calls[0]?.url.href, "https://api.x.com/2/tweets");
  assert.deepEqual(JSON.parse(String(transport.calls[0]?.options?.body)), { text: " Пост " });
  assert.equal(new Headers(transport.calls[0]?.options?.headers).get("authorization"), "Bearer test");
});

test("a failed video container never reaches the public publish endpoint", async () => {
  const transport = api(Response.json({ id: "draft" }), Response.json({ status: "ERROR" }));
  await assert.rejects(publishSocial({ platform: "threads", token: "test", accountId: "123" }, {
    text: "Ролик", videoUrl: "https://media.example/clip.mp4",
  }, transport), (error) => error instanceof SocialPublishError && error.outcome === "failed");
  assert.equal(transport.calls.length, 2);
});

test("uncertain final submissions are classified without retry or leaking provider data", async () => {
  const transport = api(Response.json({ detail: "sensitive data" }, { status: 503 }));
  await assert.rejects(publishSocial({ platform: "x", token: "test" }, { text: "Пост" }, transport),
    (error) => error instanceof SocialPublishError && error.outcome === "uncertain" && !error.message.includes("sensitive"));
  assert.equal(transport.calls.length, 1);
});

test("a rejected final submission is distinct from an unknown result", async () => {
  const transport = api(Response.json({ detail: "private text" }, { status: 403 }));
  await assert.rejects(publishSocial({ platform: "x", token: "test" }, { text: "Пост" }, transport),
    (error) => error instanceof SocialPublishError && error.outcome === "failed" && !error.message.includes("private"));
});
