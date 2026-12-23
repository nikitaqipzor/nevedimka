import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import pg from "pg";
import { closePool, getPool, withUserContext } from "../src/client.js";
import {
  capsuleMedia, capsuleProgress, claimCapsuleNotice, countReadyCapsules, finishCapsuleNotice,
  listCapsuleNotices, listCapsules, openCapsule, sealCapsule,
} from "../src/capsules.js";

// The test administrator only provisions a random disposable database and NOLOGIN role.
// All test clocks, migrations, app calls and fixtures stay inside the new database.
test("капсулы: календарь, RLS, сверка, параллельная доставка и повтор", async t => {
  const adminUrl = process.env.DATABASE_URL;
  assert.ok(adminUrl, "Нужен администратор изолированной тестовой БД");
  const suffix = randomUUID().replaceAll("-", "");
  const name = "capsules_test_" + suffix;
  const role = "capsules_role_" + suffix;
  const url = new URL(adminUrl);
  url.pathname = "/" + name;
  const admin = new pg.Client({ connectionString: adminUrl });
  const connection = { connectionString: url.toString(), options: "-c search_path=public,pg_catalog" };
  const db = new pg.Pool(connection);
  const app = new pg.Pool({ ...connection, options: connection.options + " -c role=" + role });
  const sql = (filename: string) => readFileSync(join(import.meta.dirname, "..", "migrations", filename), "utf8");
  const at = (time: string) => db.query("update test_clock set instant = $1", [time]);
  let created = false, granted = false;
  await admin.connect();
  try {
    await admin.query(`create database ${name}`);
    created = true;
    await db.query(`create table test_clock(instant timestamptz);
      insert into test_clock values ('2028-01-30 23:30Z');
      create function public.now() returns timestamptz language sql stable as
        'select instant from public.test_clock'`);
    for (const migration of ["001_init.sql", "002_rls.sql", "016_capsules.sql"]) {
      await db.query(sql(migration));
    }
    await db.query(`create role ${role} nologin nosuperuser nobypassrls`);
    granted = true;
    await db.query(`grant usage on schema public to ${role};
      grant select, insert, update, delete on all tables in schema public to ${role}`);
    let system = false;
    t.mock.method(getPool(), "connect", () => system ? db.connect() : app.connect());
    const [userId, other] = (await db.query<{ id: string }>(
      `insert into users(telegram_id, timezone) values ('123','Europe/Berlin'), ('456','UTC') returning id`
    )).rows.map(x => x.id);
    await db.query("insert into missions(user_id,title) values ($1,'Пройти маршрут')", [userId]);
    await db.query(`insert into milestones(mission_id,title,target_day)
      select id,'Половина пути',14 from missions where user_id = $1`, [userId]);
    await db.query(`insert into tasks(user_id,title,created_at)
      values ($1,'Купить карту',now()-interval '1 day')`, [userId]);
    const input = {
      id: randomUUID(), term: "month", letter: "Прочти в феврале",
      media: { mime: "image/jpeg", bytes: Buffer.from("private") },
    } as const;
    const key = { userId, id: input.id };
    const first = await sealCapsule(userId, input);
    assert.equal(first?.repeated, false);
    assert.equal(first?.item.deliverAt.toISOString(), "2028-02-29T08:00:00.000Z");
    assert.equal((await sealCapsule(userId, { ...input, letter: "Другое" }))?.repeated, true);
    const inbox = await listCapsules(userId);
    assert.equal(inbox.items.length, 1);
    assert.equal(inbox.choices[2].deliverAt.toISOString(), "2028-07-31T07:00:00.000Z");
    assert.doesNotMatch(JSON.stringify(inbox), /Прочти|Пройти маршрут|private/);
    assert.deepEqual((await listCapsules(other)).items, []);
    await db.query("update users set timezone = 'Asia/Tokyo' where id = $1", [userId]);
    await at("2028-02-29 07:59:59Z");
    assert.equal((await listCapsules(userId)).choices[3].deliverAt.toISOString(), "2029-02-28T00:00:00.000Z");
    assert.equal(await openCapsule(userId, input.id), null);
    assert.equal(await capsuleMedia(userId, input.id), null);
    assert.equal(await capsuleProgress(userId, input.id), null);
    assert.equal(await claimCapsuleNotice(key), null);
    const visible = (owner: string) => withUserContext(owner, async client =>
      (await client.query("select * from capsule_contents")).rowCount);
    assert.equal(await visible(userId), 0);

    await db.query("update missions set title = 'Дойти до озера', status = 'completed' where user_id = $1", [userId]);
    await db.query("update tasks set status = 'done' where user_id = $1", [userId]);
    await db.query("insert into tasks(user_id,title,status) values ($1,'Новая задача','done')", [userId]);
    await db.query("insert into evidences(user_id,kind) values ($1,'text')", [userId]);
    await at("2028-02-29 08:00Z");
    assert.equal(await visible(userId), 1);
    assert.equal(await visible(other), 0);
    assert.equal(await openCapsule(other, input.id), null);
    assert.equal(await countReadyCapsules(userId), 1);
    assert.equal(await capsuleProgress(userId, input.id), null);
    system = true;
    assert.deepEqual(await listCapsuleNotices(), [key]);
    system = false;
    const claims = await Promise.all([claimCapsuleNotice(key), claimCapsuleNotice(key)]);
    assert.equal(claims.filter(Boolean).length, 1);
    assert.equal(claims.find(Boolean)?.telegramId, "123");
    await finishCapsuleNotice(key, 1, "retry", 300);
    await at("2028-02-29 08:04Z");
    assert.equal(await claimCapsuleNotice(key), null);
    await at("2028-02-29 08:05Z");
    assert.equal((await claimCapsuleNotice(key))?.attempts, 2);
    await finishCapsuleNotice(key, 1, "sent"); // late ack must not settle another attempt
    await at("2028-02-29 08:21Z");
    assert.equal(await claimCapsuleNotice(key), null);
    assert.equal((await db.query("select notice from capsule_envelopes")).rows[0].notice, "uncertain");

    const opened = await openCapsule(userId, input.id);
    assert.equal(opened?.letter, input.letter);
    assert.equal(opened.item.timezone, "Europe/Berlin");
    assert.deepEqual(opened.progress.goals[0], {
      kind: "mission", title: "Пройти маршрут", before: "active", current: "completed", newTitle: "Дойти до озера",
    });
    assert.equal(opened.progress.goals[2].current, "done");
    assert.equal(opened.progress.tasksCreated, 1);
    assert.equal(opened.progress.tasksDone, 1);
    assert.equal(opened.progress.reports, 1);
    assert.equal(await countReadyCapsules(userId), 0);
    assert.deepEqual(await capsuleProgress(userId, input.id), opened.progress);
    assert.equal((await capsuleMedia(userId, input.id))?.media.toString(), "private");
    assert.equal(await capsuleMedia(other, input.id), null);
    assert.equal(await capsuleProgress(other, input.id), null);
    await db.query(sql("down/016_capsules.sql"));
    assert.equal((await db.query("select * from users")).rowCount, 2);
  } finally {
    await Promise.all([app.end(), db.end(), closePool()]);
    if (created) await admin.query(`drop database ${name}`);
    if (granted) await admin.query(`drop role ${role}`);
    await admin.end();
  }
});
