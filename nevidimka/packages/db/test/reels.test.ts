import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import * as db from "../dist/index.js";

test("Reels isolation, fencing, recovery, revocation and partial delivery", async () => {
  const root = new URL(process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/postgres");
  const name = "reeltest_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: root.href });
  await admin.connect();
  root.pathname = "/" + name;
  const setup = new pg.Client({ connectionString: root.href });
  try {
    await admin.query("create database " + name);
    await admin.query("create role " + name + " nologin nosuperuser nobypassrls");
    await setup.connect();
    const dir = join(import.meta.dirname, "../migrations");
    for (const f of readdirSync(dir)
      .filter((i) => i.endsWith(".sql"))
      .sort())
      await setup.query(readFileSync(join(dir, f), "utf8"));
    await setup.query("grant select,insert,update,delete on all tables in schema public to " + name);
    const {
      rows: [a, b],
    } = await setup.query("insert into users (telegram_id) values ('a'),('b') returning id");
    root.searchParams.set("options", "-c role=" + name);
    process.env.DATABASE_URL = root.href;
    const id = (
      await setup.query("insert into story_entries(user_id,day,note) values($1,current_date,'test') returning id", [
        a.id,
      ])
    ).rows[0].id;
    const bytes = Buffer.from("test"),
      key = db.reelDigest(bytes);
    const plan: db.ReelPlan = {
      schema: 1,
      title: "",
      notes: "",
      caption: "",
      demo: false,
      speaker: "Pavel",
      height: 1280,
      delay: 0,
      voice: null,
      music: null,
      assets: [key],
      labels: ["test"],
      facts: [{ id, source: "entry", text: "test" }],
      scenes: [{ text: "one", source: id, shot: 0 }],
    };
    const files = new Map([[key, { mime: "image/jpeg", bytes }]]);
    const [v, dup] = await Promise.all([1, 2].map(() => db.saveReel(a.id, plan, files, null, true)));
    assert.equal(v.id, dup.id);
    assert.equal(await db.readReel(b.id, v.id), undefined);
    assert.equal(await db.reelMedia(b.id, v.id, key), undefined);
    assert.equal(await db.cancelReel(b.id, v.id), false);
    await assert.rejects(db.saveReel(b.id, plan, files, null, true), /revoked:1/);
    await assert.rejects(db.saveReel(b.id, { ...plan, facts: [] }, new Map(), null, true), /media/);
    await assert.rejects(db.saveReel(a.id, { ...plan, delay: 5 }, new Map(), null, false), /conflict/);
    await db.withUserContext(b.id, async (c) => {
      assert.equal((await c.query("select * from reel_versions")).rowCount, 0);
      assert.equal((await c.query("select * from reel_assets")).rowCount, 0);
    });
    await db.closePool();
    root.searchParams.delete("options");
    process.env.DATABASE_URL = root.href;
    const first = (await db.claimReel())!;
    assert.equal(await db.claimReel(), undefined);
    await setup.query("update reel_versions set updated_at=now()-interval '2 minutes'");
    const recovered = (await db.claimReel())!;
    assert.equal(recovered.attempts, 2);
    assert.equal(await db.markReel(first, "ready", undefined, bytes), false);
    assert.equal(await db.markReel(recovered, "ready", undefined, bytes), true);
    assert.equal(await db.reelMedia(b.id, v.id, "output"), undefined);
    assert.deepEqual((await db.reelMedia(a.id, v.id, "output"))?.bytes, bytes);
    const next = await db.saveReel(a.id, { ...plan, delay: 50 }, new Map(), v.id, true);
    const claim = (await db.claimReel())!;
    assert.equal(await db.cancelReel(a.id, next.id), true);
    assert.equal(await db.markReel(claim, "ready", undefined, bytes), false);
    await setup.query("delete from story_entries where id=$1", [id]);
    await assert.rejects(db.readReel(a.id, v.id), /revoked:1/);
    await assert.rejects(db.reelMedia(a.id, v.id, "output"), /revoked:1/);
    assert.equal(await db.claimStudioDelivery(), null);
    const input: db.StudioUploadInput = {
      id: randomUUID(),
      mime: "video/mp4",
      bytes,
      platforms: ["telegram", "instagram"],
      caption: "test",
      channelId: "test",
    };
    await db.createStudioUpload(a.id, input);
    const ok = (await db.claimStudioDelivery())!;
    await db.finishStudioDelivery(a.id, ok.id, "published", "test");
    await db.claimStudioDelivery();
    await setup.query("update studio_deliveries set updated_at=now()-interval '31 minutes' where status='sending'");
    await db.createStudioUpload(a.id, input);
    assert.equal(await db.claimStudioDelivery(), null);
    assert.deepEqual((await db.listStudioDeliveries(a.id)).map((d) => d.status).sort(), ["published", "uncertain"]);
    await assert.rejects(db.createStudioUpload(a.id, { ...input, caption: "changed" }), /CONFLICT/);
  } finally {
    await db.closePool();
    await setup.end();
    await admin.query("drop database if exists " + name);
    await admin.query("drop role if exists " + name);
    await admin.end();
  }
});
