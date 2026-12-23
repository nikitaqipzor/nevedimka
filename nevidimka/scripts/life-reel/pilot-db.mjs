// Windows-only, dedicated local test cluster. No shared connection string or production migrations.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const dbname = "nevidimka_reel_pilot";
const port = 55439;
export const store = join(process.env.LOCALAPPDATA,"Nevidimka","ReelPilot01");

export async function lockStore() {
  const run = (cmd,args) => execFileSync(cmd,args,{encoding:"utf8",windowsHide:true,stdio:["ignore","pipe","pipe"]});
  await mkdir(store,{recursive:true});
  if ((await lstat(store)).isSymbolicLink()) throw Error("directory");
  const sid = run("whoami",["/user","/fo","csv","/nh"]).match(/S-1-5-\d+(?:-\d+)+/)?.[0];
  if (!sid) throw Error("no sid");
  run("icacls",[store,"/inheritance:r","/grant:r",`*${sid}:(OI)(CI)F`]);
  for (const name of ["codes","temp"]) await mkdir(join(store,name),{recursive:true});
}

export async function pilotDb(tools) {
  const dir = join(store,"pg");
  const seedFile = join(store,"instance.json");
  const random = () => randomBytes(32).toString("hex");
  if (!existsSync(seedFile))
    await writeFile(seedFile,JSON.stringify({admin:random(), web:random()}),{flag:"wx"});
  const seed = JSON.parse(await readFile(seedFile,"utf8"));
  if (![seed.admin,seed.web].every(v=>/^[a-f0-9]{64}$/.test(v))) throw Error("test seed");
  const options = {windowsHide:true,stdio:["pipe","pipe","pipe"],timeout:60000};
  const cmd = (name,args,extra={})=>execFileSync(join(resolve(tools),"bin",name+".exe"),args,{...options,...extra});
  if (!existsSync(join(dir,"PG_VERSION"))) {
    const init=join(store,"init-"+random());
    await writeFile(init,seed.admin+"\n",{flag:"wx"});
    try {
      cmd("initdb",["-D",dir,"-U","reel_admin","--auth=scram-sha-256","--pwfile="+init,"--encoding=UTF8","--locale=C"]);
    } finally {await unlink(init);}
  }
  try {cmd("pg_ctl",["-D",dir,"status"]);} catch {
    cmd("pg_ctl",["-D",dir,"-w","-l",join(store,"pg.log"),"-o","-p "+port+" -h 127.0.0.1 -c log_statement=none -c log_min_error_statement=panic -c log_parameter_max_length_on_error=0","start"],{stdio:"ignore"});
  }
  const url = (name,pwd,db) => "postgresql://"+name+":"+pwd+"@127.0.0.1:"+port+"/"+db;
  const admin = db=>new pg.Client({connectionString:url("reel_admin",seed.admin,db)});
  const bootstrap = admin("postgres");
  await bootstrap.connect();
  try {
    const path=(await bootstrap.query("show data_directory")).rows[0].data_directory;
    if(resolve(path).toLowerCase()!==resolve(dir).toLowerCase()) throw Error("unexpected database");
    if (!(await bootstrap.query("select 1 from pg_database where datname=$1",[dbname])).rowCount)
      await bootstrap.query("create database "+dbname);
  } finally { await bootstrap.end(); }
  const client = admin(dbname);
  await client.connect();
  try {
    await client.query("begin");
    if (!(await client.query("select to_regclass('public.reel_versions') as name")).rows[0].name) {
      const migrations=fileURLToPath(new URL("../../packages/db/migrations/",import.meta.url));
      const files=(await readdir(migrations)).filter(n=>/^(00[1-9]|01\d)_.*\.sql$|^020_reels\.sql$/.test(n)).sort();
      for(const name of files) await client.query(await readFile(join(migrations,name),"utf8"));
      await client.query("create role reel_browser login password '"+seed.web+"'");
      await client.query("grant select, insert, update on reel_versions,reel_assets to reel_browser");
      await client.query("grant select on story_entries,evidences,tasks,daily_plans to reel_browser");
      await client.query("insert into users(telegram_id) values('local-reel-owner')");
    }
    const [{id}] = (await client.query("select id from users where telegram_id='local-reel-owner'")).rows;
    await client.query("commit");
    return {id, browser:url("reel_browser",seed.web,dbname),worker:url("reel_admin",seed.admin,dbname)};
  } finally { await client.end(); }
}

// Called only by the dedicated launcher. Referenced clips live until the last version using them expires.
export async function expire(db) {
  const address=new URL(db.worker);
  if(address.hostname!=="127.0.0.1" || address.port!==String(port) || address.pathname!=="/"+dbname) throw Error("scope");
  const c=new pg.Client({connectionString:db.worker});
  await c.connect();
  try {
    await c.query("begin");
    await c.query("select pg_advisory_xact_lock(hashtext($1))",["reels:"+db.id]);
    const versions=await c.query("delete from reel_versions where user_id=$1 and created_at <= now()-interval '24 hours'",[db.id]);
    const assets=await c.query(`delete from reel_assets a where a.user_id=$1 and not exists (
      select 1 from reel_versions v where v.user_id=a.user_id and
      (v.plan->'assets' ? a.digest or v.plan->>'voice'=a.digest or v.plan->>'music'=a.digest))`,[db.id]);
    await c.query("commit");
    return [versions.rowCount,assets.rowCount];
  } finally {await c.end();}
}

