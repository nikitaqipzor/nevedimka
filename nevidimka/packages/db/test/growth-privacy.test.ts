import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import * as db from "../dist/index.js";

test("вступление в комнату не раскрывает личные данные участников", async () => {
  const adminUrl = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";
  const name = "growth_test_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  const url = new URL(adminUrl);
  url.pathname = "/" + name;
  const setup = new pg.Client({ connectionString: url.href });
  try {
    await admin.query("create database " + name);
    await admin.query("create role " + name + " nologin nosuperuser nobypassrls");
    await setup.connect();
    const dir = join(import.meta.dirname, "../migrations");
    for (const file of readdirSync(dir).filter(f => f.endsWith(".sql")).sort()) {
      await setup.query(readFileSync(join(dir, file), "utf8"));
    }
    const { rows: [owner, guest] } = await setup.query(
      "insert into users (telegram_id) values ('growth-owner'),('growth-guest') returning id"
    );
    await setup.query("grant select, insert, update, delete on all tables in schema public to " + name);
    await setup.query("grant usage, select on all sequences in schema public to " + name);
    url.searchParams.set("options", "-c role=" + name);
    process.env.DATABASE_URL = url.href;
    const who = await db.getPool().query("select current_user");
    assert.equal(who.rows[0].current_user, name);

    const day = "2021-12-31";
    const entry = await db.createStoryEntry(owner.id, {
      day, missionId: null, text: "Личная запись", media: { mime: "image/jpeg", bytes: Buffer.from("photo") },
    });
    assert.ok(entry);
    const profile = await db.addProfileMapEntry(owner.id, { category: "values", text: "Тишина" });
    assert.ok(profile);
    const { idea } = await db.saveIncubatorIdea(owner.id, "Домашняя студия");
    assert.equal((await db.claimIncubatorReview(owner.id, idea.id)).state, "claimed");
    const letterId = randomUUID();
    await db.sealCapsule(owner.id, { id: letterId, term: "month", letter: "Себе", media: null });
    assert.equal(await db.openCapsule(owner.id, letterId), null);
    assert.equal(await db.withUserContext(owner.id, async c =>
      (await c.query("select * from capsule_contents")).rowCount), 0);

    // A calendar month and day 180 can end together. The second film
    // must wait for the first one without being skipped or queued twice.
    assert.equal((await db.readStorySchedule(owner.id)).schedule, null);
    await db.setStorySchedule(owner.id, true);
    const due = await db.readStorySchedule(owner.id);
    assert.ok(due.schedule);
    const advanceClock = () => setup.query("update story_schedules set check_at=now() where user_id=$1", [owner.id]);
    await setup.query("update story_schedules set month_end=$2,film_end=$2 where user_id=$1", [owner.id, day]);
    await Promise.all([db.scheduleNextStory(owner.id), db.scheduleNextStory(owner.id)]);
    await advanceClock();
    await db.scheduleNextStory(owner.id);
    const first = await db.readStorySchedule(owner.id);
    assert.equal(first.archive.length, 1);
    assert.equal(first.archive[0].kind, "documentary");
    assert.deepEqual(first.schedule, { month: day, documentary: "2022-06-29" });
    await setup.query("update story_exports set status='ready',bytes=$1 where user_id=$2", [Buffer.from("film"), owner.id]);
    await advanceClock();
    await db.scheduleNextStory(owner.id);
    const second = await db.readStorySchedule(owner.id);
    assert.equal(second.schedule?.month, "2022-01-31");
    assert.deepEqual(second.archive.map(f => f.kind), ["month", "documentary"]);
    await db.setStorySchedule(owner.id, false);
    await advanceClock();
    await db.scheduleNextStory(owner.id);
    assert.equal((await db.readStorySchedule(owner.id)).schedule, null);
    assert.equal((await db.readStorySchedule(owner.id)).archive.length, 2);

    const { room } = await db.changeCircle(owner.id, {
      action: "create", title: "Студия", nickname: "Сова", consent: true,
    });
    assert.ok(room);
    const roomId = room.id;
    const { code } = await db.changeCircle(owner.id, { action: "invite", roomId });
    assert.ok(code);
    const joined = await db.changeCircle(guest.id, { action: "join", code, nickname: "Лис", consent: true });
    assert.equal(joined.room?.members.length, 2);
    assert.equal(JSON.stringify(joined).includes(owner.id), false);
    assert.equal((await db.getStorySources(owner.id, day, "UTC")).items[0].id, entry);
    assert.equal(await db.getStoryMedia(guest.id, entry, "entry"), null);
    assert.deepEqual(await db.readStorySchedule(guest.id), { schedule: null, archive: [] });
    assert.deepEqual(await db.listProfileMap(guest.id), []);
    assert.equal(await db.selectProfileMapFacts(guest.id, [profile]), null);
    assert.equal((await db.claimIncubatorReview(guest.id, idea.id)).state, "unavailable");
    assert.deepEqual((await db.listCapsules(guest.id)).items, []);
    const backup = await db.exportUserData(owner.id);
    assert.deepEqual(backup.capsule_contents, []);
    assert.equal((backup.story_entries as object[]).length, 1);
    assert.equal(JSON.stringify(backup).includes("Личная запись"), true);
    assert.equal(JSON.stringify(backup).includes("Лис"), false);
    assert.equal(JSON.stringify(backup).includes(code), false);
    const guestBackup = await db.exportUserData(guest.id);
    assert.deepEqual(guestBackup.story_entries, []);
    assert.deepEqual(guestBackup.idea_incubator, []);
    assert.deepEqual(guestBackup.profile_map_versions, []);
    await db.withUserContext(guest.id, async client => {
      for (const table of ["story_entries", "story_schedules", "story_exports", "profile_map_versions", "idea_incubator", "capsule_envelopes", "circle_invites"]) {
        assert.equal((await client.query("select * from " + table)).rowCount, 0, table);
      }
    });
    await db.changeCircle(guest.id, { action: "leave", roomId, confirmed: true });
    await assert.rejects(db.readCircles(guest.id, roomId), db.CircleAccessError);
    assert.equal((await db.listProfileMap(owner.id)).length, 1);
  } finally {
    await db.closePool();
    await setup.end();
    await admin.query("drop database if exists " + name);
    await admin.query("drop role if exists " + name);
    await admin.end();
  }
});
