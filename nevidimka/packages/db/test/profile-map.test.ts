import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import pg from "pg";
import {
  addProfileMapEntry, closePool, editProfileMapEntry, getPool, listProfileMap,
  listProfileMapChanges, removeProfileMapEntry, selectProfileMapFacts, withUserContext,
} from "../dist/index.js";

const adminUrl = process.env.DATABASE_URL;
const migration = (name: string) => readFileSync(new URL("../migrations/" + name, import.meta.url), "utf8");

// Like migrations.test.ts this needs an isolated test cluster with CREATEDB /
// CREATEROLE. No production migration or existing database is used as a fixture.
test("карта — RLS, версии, проверка источников и удаление истории", { skip: !adminUrl }, async (t) => {
  const name = "map_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: adminUrl });
  const url = new URL(adminUrl!);
  url.pathname = "/" + name;
  const fixture = new pg.Pool({ connectionString: url.toString() });
  await admin.connect();
  let created = false;
  let roleCreated = false;
  try {
    await admin.query(`create database ${name}`);
    created = true;
    await admin.query(`create role ${name} nologin nosuperuser nobypassrls`);
    roleCreated = true;
    await fixture.query(migration("001_init.sql"));
    const [a, b] = (await fixture.query<{ id: string }>(
      "insert into users (telegram_id) values ('map-a'), ('map-b') returning id"
    )).rows;
    await fixture.query(migration("015_profile_map.sql"));
    await fixture.query(`grant usage on schema public to ${name}`);
    await fixture.query(`grant select, insert, update, delete on profile_map_entries, profile_map_versions to ${name}`);
    await fixture.query(`grant usage on all sequences in schema public to ${name}`);
    t.mock.method(getPool(), "connect", async () => {
      const client = await fixture.connect();
      try {
        await client.query(`set role ${name}`);
        return client;
      } catch (err) {
        client.release(true);
        throw err;
      }
    });

    assert.deepEqual(await listProfileMap(a.id), []);
    const fact = { category: "skills", text: "Монтаж" } as const;
    const first = await addProfileMapEntry(a.id, fact);
    assert.ok(first);
    assert.deepEqual(await selectProfileMapFacts(a.id, [first]), [fact]);
    assert.equal(await selectProfileMapFacts(b.id, [first]), null);
    assert.equal(await addProfileMapEntry(b.id, fact, [first]), null);
    assert.equal(await editProfileMapEntry(b.id, first, fact), null);
    assert.equal(await removeProfileMapEntry(b.id, first), false);

    // No WHERE clause: these checks would fail if isolation came only from
    // repository filters or the connection bypassed RLS.
    await withUserContext(b.id, async (client) => {
      assert.equal((await client.query("select * from profile_map_entries")).rowCount, 0);
      assert.equal((await client.query("select * from profile_map_versions")).rowCount, 0);
    });
    await assert.rejects(withUserContext(b.id, (client) => client.query(
      "insert into profile_map_entries(user_id,origin) values ($1,'manual')", [a.id]
    )), { code: "42501" });

    const changed = await editProfileMapEntry(a.id, first, { ...fact, text: "Монтаж видео" });
    assert.ok(changed);
    assert.equal(changed.revision, 2);
    assert.equal(await selectProfileMapFacts(a.id, [first]), null);
    assert.equal(await addProfileMapEntry(a.id, fact, [first]), null);
    assert.equal(await editProfileMapEntry(a.id, first, fact), null);
    assert.equal(await removeProfileMapEntry(a.id, first), false);
    const preview = await addProfileMapEntry(a.id, { category: "learning", text: "Видеоуроки" }, [changed]);
    assert.equal(preview?.origin, "reviewed");
    const { changes } = await listProfileMapChanges(a.id, null);
    assert.equal(changes.length, 3);
    assert.deepEqual(changes[1].previous, fact);
    assert.equal((await listProfileMapChanges(a.id, changes[1].eventId)).changes.length, 1);
    assert.equal(await removeProfileMapEntry(a.id, changed), true);
    assert.equal((await listProfileMapChanges(a.id, null)).changes.length, 1);
    assert.deepEqual(await listProfileMap(a.id), [preview]);
  } finally {
    await closePool();
    await fixture.end();
    if (created) await admin.query(`drop database ${name}`);
    if (roleCreated) await admin.query(`drop role ${name}`);
    await admin.end();
  }
});
