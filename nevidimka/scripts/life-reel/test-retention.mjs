// Fixtures limited to the separate pilot cluster. Never changes existing versions.
import pg from "pg";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pilotDb,expire } from "./pilot-db.mjs";
const db=await pilotDb(process.argv[2]);
const c=new pg.Client({connectionString:db.worker});
await c.connect();
try {
  const owner=randomUUID(), old=randomUUID(), recent=randomUUID();
  await c.query("begin");
  await c.query("insert into users(id,telegram_id) values($1,$2)",[owner,"ttl-test-"+owner]);
  for(const digest of ["a".repeat(64),"b".repeat(64)])
    await c.query("insert into reel_assets(user_id,digest,mime,bytes) values($1,$2,'audio/ogg',$3)",[owner,digest,Buffer.of(1)]);
  await c.query(`insert into reel_versions (id,user_id,revision,plan,fingerprint,status,output,created_at)
    values ($1,$2,1,$3,'old','ready',$4,now()-interval '25 hours'),
    ($5,$2,2,$6,'recent','draft',null,now()-interval '23 hours')`,
    [old,owner,{assets:["a".repeat(64)],voice:"b".repeat(64)},Buffer.of(2),recent,{assets:[],voice:"b".repeat(64)}]);
  await c.query("commit");
  assert.deepEqual(await expire({...db,id:owner}),[1,1]);
  assert.deepEqual((await c.query("select id from reel_versions where user_id=$1",[owner])).rows,[{id:recent}]);
  assert.deepEqual((await c.query("select digest from reel_assets where user_id=$1",[owner])).rows,[{digest:"b".repeat(64)}]);
  await c.query("update reel_versions set created_at=now()-interval '25 hours' where id=$1 and user_id=$2",[recent,owner]);
  assert.deepEqual(await expire({...db,id:owner}),[1,1]);
  await c.query("delete from users where id=$1 and telegram_id=$2",[owner,"ttl-test-"+owner]);
  console.log("OK: expired version and MP4 removed, shared source retained until last reference expired");
} finally {await c.end();}

