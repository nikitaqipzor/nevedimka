import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import pg from "pg";

const adminUrl = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";
const database = "nevidimka_social_queue_test";
const testUrl = new URL(adminUrl);
testUrl.pathname = `/${database}`;
const admin = new pg.Client({ connectionString: adminUrl });
let db: typeof import("../dist/index.js");
let userId: string;
let otherUserId: string;

before(async () => {
  await admin.connect();
  await admin.query(`create database ${database}`);
  const client = new pg.Client({ connectionString: testUrl.toString() });
  await client.connect();
  try {
    const migrations = join(import.meta.dirname, "..", "migrations");
    for (const file of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort()) {
      await client.query(readFileSync(join(migrations, file), "utf8"));
    }
  } finally {
    await client.end();
  }
  process.env.DATABASE_URL = testUrl.toString();
  db = await import("../dist/index.js");
  userId = (await db.getOrCreateUser({ telegramId: "social-test" })).id;
  otherUserId = (await db.getOrCreateUser({ telegramId: "social-test-other" })).id;
});

after(async () => {
  await db?.closePool();
  try {
    await admin.query(`drop database if exists ${database}`);
  } finally {
    await admin.end();
  }
});

async function newText() {
  const text = "Точная версия с пробелом ";
  const draft = await db.createContentDraft({ userId, sourceText: text });
  await db.updateDraftStatus(userId, draft.id, "ready_for_review");
  const version = await db.addContentVersion({ userId, draftId: draft.id, step: "final", text, privacyFlags: [] });
  await db.setChosenVersion(userId, draft.id, version.id);
  return { sourceKind: "text" as const, sourceId: draft.id, revisionId: version.id, text };
}

test("queue checks ownership and exact approved text, with one claim per platform", async () => {
  const source = await newText();
  const request = { ...source, platforms: ["x", "threads"] as const };
  assert.equal(await db.enqueueSocialDeliveries(otherUserId, request), null);
  assert.equal(await db.enqueueSocialDeliveries(userId, { ...request, text: source.text.trim() }), null);
  const [first, duplicate] = await Promise.all([
    db.enqueueSocialDeliveries(userId, request), db.enqueueSocialDeliveries(userId, request),
  ]);
  assert.deepEqual(first?.map((row) => row.id), duplicate?.map((row) => row.id));
  assert.equal(first?.length, 2);
  assert.deepEqual(await db.listSocialDeliveries(otherUserId, "text", source.sourceId), []);

  const [firstClaim, secondClaim] = await Promise.all([
    db.claimSocialDeliveries(["x", "threads"]), db.claimSocialDeliveries(["x", "threads"]),
  ]);
  const claimed = [...firstClaim, ...secondClaim];
  assert.equal(new Set(claimed.map((row) => row.id)).size, 2);
  assert.equal(claimed.length, 2);
  const x = claimed.find((row) => row.platform === "x");
  const threads = claimed.find((row) => row.platform === "threads");
  assert.ok(x && threads);
  assert.equal(await db.finishSocialDelivery(userId, x.id, { status: "published", externalId: "external" }), true);
  assert.equal(await db.finishSocialDelivery(userId, threads.id, { status: "uncertain", error: "Requires verification" }), true);
  assert.deepEqual(await db.claimSocialDeliveries(["x", "threads"]), []);

  const updated = await db.addContentVersion({ userId, draftId: source.sourceId, step: "final", text: "Updated", privacyFlags: [] });
  await db.setChosenVersion(userId, source.sourceId, updated.id);
  const result = await db.enqueueSocialDeliveries(userId, { ...request, revisionId: updated.id, text: "Updated" });
  assert.deepEqual(result?.map((row) => row.id), first?.map((row) => row.id));
  assert.ok(result?.every((row) => row.revisionId === source.revisionId && row.text === source.text));
});

test("video queue stores only the path of the owned final render and recovers a stale claim", async () => {
  const asset = await db.createVideoAsset({ userId, originalStoragePath: "in/clip.mp4" });
  const render = await db.createVideoRender({ userId, videoAssetId: asset.id, kind: "final", storagePath: "out/clip.mp4" });
  const request = { sourceKind: "video" as const, sourceId: asset.id, revisionId: render.id, platforms: ["instagram"] as const, text: "Caption" };
  assert.equal(await db.enqueueSocialDeliveries(userId, request), null);
  const publication = await db.createVideoPublication({
    userId, videoAssetId: asset.id, videoRenderId: render.id, channelId: "test", publishedHtml: "Caption",
  });
  await db.markPublicationSent(userId, publication.id, 123);
  await db.updateVideoAssetStatus(userId, asset.id, "published");
  assert.equal(await db.enqueueSocialDeliveries(userId, { ...request, videoPath: "someone/else.mp4" }), null);
  const result = await db.enqueueSocialDeliveries(userId, request);
  assert.equal(result?.[0]?.videoPath, "out/clip.mp4");
  const [claimed] = await db.claimSocialDeliveries(["instagram"]);
  assert.ok(claimed);
  await db.getPool().query("update social_deliveries set updated_at = now() - interval '31 minutes' where id = $1", [claimed.id]);
  assert.equal(await db.recoverStaleSocialDeliveries(), 1);
  assert.equal((await db.listSocialDeliveries(userId, "video", asset.id))[0]?.status, "uncertain");
  assert.deepEqual(await db.claimSocialDeliveries(["instagram"]), []);
});

test("studio upload is atomic, scoped and idempotent across concurrent submissions", async () => {
  const input: import("../dist/index.js").StudioUploadInput = {
    id: "aa000000-1111-2222-3333-444444444444", bytes: Buffer.from([0, 128, 255]),
    caption: "approved", mime: "image/jpeg", platforms: ["threads", "telegram", "instagram"], channelId: "-100",
  };
  await Promise.all([
    db.createStudioUpload(userId, input),
    db.createStudioUpload(userId, { ...input, platforms: ["telegram", "instagram", "threads"] }),
  ]);
  for (const change of [{ caption: "edited" }, { channelId: "other" }, { bytes: Buffer.from("other") },
    { mime: "video/mp4" }, { platforms: ["threads" as const] }]) {
    await assert.rejects(db.createStudioUpload(userId, { ...input, ...change }), /STUDIO_UPLOAD_CONFLICT/);
  }
  const deliveries = await db.listStudioDeliveries(userId);
  assert.equal(deliveries.length, 3);
  assert.deepEqual(await db.listStudioDeliveries(otherUserId), []);
  for (const d of deliveries) assert.equal(await db.getStudioMedia(userId, d.id), null);

  // Exercise the policies without the test connection's BYPASSRLS privilege.
  const client = new pg.Client({ connectionString: testUrl.toString() });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("create role studio_policy_test nologin nobypassrls");
    await client.query("grant usage on schema public to studio_policy_test");
    await client.query("grant select on studio_uploads, studio_deliveries to studio_policy_test");
    await client.query("set local role studio_policy_test");
    for (const owner of [userId, otherUserId]) {
      await client.query("select set_config('app.current_user_id',$1,true)", [owner]);
      assert.equal((await client.query("select id from studio_uploads")).rowCount, owner === userId ? 1 : 0);
      assert.equal((await client.query("select id from studio_deliveries")).rowCount, owner === userId ? 3 : 0);
    }
  } finally {
    await client.query("rollback");
    await client.end();
  }

  const jobs = await Promise.all(Array.from({length: 4}, () => db.claimStudioDelivery()));
  assert.equal(jobs.filter(Boolean).length, 3);
  assert.deepEqual(new Set(jobs.flatMap(job => job ? [job.id] : [])), new Set(deliveries.map(d => d.id)));
  for (const job of jobs) {
    if (!job) continue;
    assert.deepEqual(job.bytes, input.bytes);
    assert.equal(await db.getStudioMedia(otherUserId, job.id), null);
    assert.deepEqual(await db.getStudioMedia(userId, job.id),
      job.platform === "telegram" ? null : { mime: input.mime, bytes: input.bytes });
    await assert.rejects(db.finishStudioDelivery(otherUserId, job.id, "failed", null));
    if (job.platform === "telegram") await db.finishStudioDelivery(userId, job.id, "published", "123");
    else await db.finishStudioDelivery(userId, job.id, job.platform === "threads" ? "failed" : "uncertain", null);
    assert.equal(await db.getStudioMedia(userId, job.id), null);
    await assert.rejects(db.finishStudioDelivery(userId, job.id, "failed", null));
  }
  await db.createStudioUpload(userId, input);
  assert.equal(await db.claimStudioDelivery(), null);
  assert.deepEqual((await db.listStudioDeliveries(userId)).map(d => d.status).sort(), ["failed", "published", "uncertain"]);
});
