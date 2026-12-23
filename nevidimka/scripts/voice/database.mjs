import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import pg from 'pg';

const root = import.meta.dirname;
// Only the standalone phone build ships this marker. Its cluster, keys and
// application role are created under a different runtime directory.
const phone = existsSync(join(root, 'north-test.marker'));
const port = phone ? 43972 : 43962;
const state = join(root, '..', 'state');
const cluster = join(state, 'pgdata');
const binary = name => join(root,'..','pgsql','bin',name+'.exe');
const keyFile = join(state, 'credentials.dpapi');
const hidden = {windowsHide:true,stdio:['ignore','ignore','ignore']};

function protect(data, mode) {
  // Private random database credentials, encrypted for the current Windows account.
  const command = `Add-Type -AssemblyName System.Security
  $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
  $out=[System.Security.Cryptography.ProtectedData]::${mode}($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)
  [Console]::Write([Convert]::ToBase64String($out))`;
  const ps = join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
  const r = spawnSync(ps,['-NoProfile','-NonInteractive','-Command',command],
    {windowsHide:true,input:data.toString('base64'),timeout:15000,encoding:'utf8'});
  if(r.status!==0 || !r.stdout?.trim()) throw Error('Windows credential store');
  return Buffer.from(r.stdout.trim(),'base64');
}

function credentials(init) {
  if(init && !existsSync(keyFile) && !existsSync(cluster)) {
    const random = () => randomBytes(36).toString('hex');
    writeFileSync(keyFile, protect(Buffer.from(JSON.stringify({ admin:random(), app:random(), jwt:random() })), 'Protect'),{flag:'wx'});
  }
  return JSON.parse(protect(readFileSync(keyFile),'Unprotect').toString('utf8'));
}

async function initialize(admin) {
  const name='\\\\.\\pipe\\nevidimka-'+randomBytes(18).toString('hex');
  const pipe=createServer(s=>{s.on('error',()=>{});s.end(admin+'\n');});
  await new Promise((resolve,reject)=>pipe.once('error',reject).listen(name,resolve));
  try {
    await new Promise((resolve,reject)=>{
      const child=spawn(binary('initdb'),['-D',cluster,'--no-locale','--encoding=UTF8','--auth=scram-sha-256',
        '--username=voice_admin','--pwfile='+name],{...hidden,timeout:90000});
      child.on('error',reject);
      child.on('exit',code=>code===0?resolve():reject(Error('initdb')));
    });
  } finally {pipe.close();}
}

function control(action) {
  const params=action==='start'?['-o','-h 127.0.0.1 -p '+port,'-l',join(state,'postgres.log')]:['-m','fast'];
  return spawnSync(binary('pg_ctl'),['-D',cluster,'-w',...params,action],{...hidden,timeout:75000}).status;
}

export function stopDatabase() {
  if (existsSync(join(cluster,'postmaster.pid')) && control('stop')!==0) throw Error('pg stop');
}

export async function startDatabase(init=false) {
  const secrets=credentials(init);
  if(init && !existsSync(cluster)) await initialize(secrets.admin);
  const isRunning = spawnSync(binary('pg_ctl'),['-D',cluster,'status'],hidden).status===0;
  if(!isRunning && control('start')!==0) throw Error('pg start');
  const client = new pg.Client({host:'127.0.0.1',port,user:'voice_admin',database:'postgres',password:secrets.admin,connectionTimeoutMillis:5000});
  await client.connect();
  try {
    const location=(await client.query('show data_directory')).rows[0].data_directory;
    if(join(location).toLowerCase()!==join(cluster).toLowerCase()) throw Error('unexpected cluster');
    if(init) {
      await client.query('begin');
      await client.query('create table if not exists schema_migrations(filename text primary key, applied_at timestamptz not null default now())');
      const folder=join(root,'migrations');
      for (const name of readdirSync(folder).filter(f=>f.endsWith('.sql')).sort()){
        if((await client.query('select 1 from schema_migrations where filename=$1',[name])).rowCount) continue;
        await client.query(readFileSync(join(folder,name),'utf8'));
        await client.query('insert into schema_migrations(filename) values ($1)',[name]);
      }
      if(!(await client.query("select 1 from pg_roles where rolname='voice_app'")).rowCount){
        // The shared Telegram bootstrap upserts users before a user context exists.
        // Only that table belongs to the runtime role. RLS remains in force on ideas and AI logs.
        if(!/^[0-9a-f]{72}$/.test(secrets.app))throw Error('credentials');
        await client.query("create role voice_app login nosuperuser nocreatedb nocreaterole nobypassrls password '"+secrets.app+"'");
        await client.query('alter table users owner to voice_app');
        if (phone) {
          await client.query('grant select, insert, update, delete on all tables in schema public to voice_app');
          await client.query('revoke all on schema_migrations from voice_app');
          await client.query('grant usage, select on all sequences in schema public to voice_app');
        } else {
          await client.query('grant select,insert on ideas,ai_logs to voice_app');
          await client.query('grant select on idea_incubator to voice_app');
        }
      }
      await client.query('commit');
    }
    const {rows:[role]}=await client.query("select rolsuper,rolbypassrls from pg_roles where rolname='voice_app'");
    if(!role || role.rolsuper || role.rolbypassrls) throw Error('runtime role');
  }finally{await client.end()}
  return {DATABASE_URL:'postgresql://voice_app:'+secrets.app+'@127.0.0.1:'+port+'/postgres', JWT_SECRET:secrets.jwt};
}
