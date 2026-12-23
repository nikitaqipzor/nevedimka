import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { setTimeout as delay } from 'node:timers/promises';
import { startDatabase, stopDatabase } from './database.mjs';
import { gateway } from './gateway.mjs';

const base=dirname(import.meta.dirname);
const phone=existsSync(join(import.meta.dirname,'north-test.marker'));
const webPort=phone?43973:43963;
const gatewayPort=phone?43974:43964;
const state=join(base,'state');
mkdirSync(state,{recursive:true});
const log=join(state,'events.log');
function event(message){
  if(existsSync(log) && statSync(log).size>512000)writeFileSync(log,'');
  appendFileSync(log,new Date().toISOString()+' '+message+'\n');
}
const system=Object.fromEntries(Object.entries(process.env).filter(([k])=>
  /^(systemroot|windir|comspec|path|pathext|home|temp|tmp|userprofile|appdata|localappdata|programfiles|systemdrive|number_of_processors)$/i.test(k)));
const config=JSON.parse(readFileSync(join(base,'runtime.json'),'utf8'));
const host=config.host;
const settings=parseEnv(readFileSync(config.botFile,'utf8'));
const botToken=settings.TELEGRAM_BOT_TOKEN, owner=settings.OWNER_TELEGRAM_ID;
if(!/^\d+:[a-zA-Z0-9_-]+$/.test(botToken)||!/^\d{5,16}$/.test(owner)||!/^[-a-z0-9]+\.ngrok-free\.(app|dev)$/.test(host))
  throw Error('Voice configuration incomplete');
let web, tunnel, server, stopping=false;
const children=new Set();
function launch(name,exe,args,env){
  const child=spawn(exe,args,{cwd:base,windowsHide:true,env,stdio:'ignore'});
  children.add(child);
  event(name+' started pid '+child.pid);
  function done(){if(children.delete(child)) event(name+' stopped');}
  child.on('exit',done);
  child.on('error',done);
  return child;
}
function status(message){
  writeFileSync(join(state,'status.json'),JSON.stringify({state:message,at:new Date().toISOString(),pid:process.pid,
    web:web?.pid,tunnel:tunnel?.pid}));
}
async function shutdown(){
  if(stopping) return;
  stopping=true;
  tunnel?.kill();
  server?.close();
  server?.closeAllConnections();
  web?.kill();
  await delay(700);
  try {stopDatabase()} catch {event('Check PostgreSQL shutdown');}
  status('stopped');
  event('Stopped');
  process.exit(0);
}
process.once('SIGTERM',shutdown);
process.once('SIGINT',shutdown);

async function healthy(){
  try {
    const res=await fetch('http://127.0.0.1:'+webPort+'/api/ideas',{signal:AbortSignal.timeout(6000)});
    await res.body?.cancel();
    return res.status===401;
  }catch{return false;}
}

async function databaseOnline(connectionString){
  const check=new pg.Client({connectionString,connectionTimeoutMillis:4000,query_timeout:4000});
  try {
    await check.connect();
    await check.query('select 1');
    return true;
  }catch{return false;}
  finally {await check.end().catch(()=>{});}
}

async function endpointOnline(){
  try{
    const r=await fetch('http://127.0.0.1:4040/api/tunnels',{signal:AbortSignal.timeout(3000)});
    const data=await r.json();
    return data.tunnels.some(t=>t.public_url==='https://'+host && t.config?.inspect===false);
  }catch{return false;}
}

async function main(){
  const db=await startDatabase(process.argv.includes('--init'));
  if(process.argv.includes('--init')){stopDatabase(); event('Database initialized');return;}
  server=gateway({host,owner,botToken,jwt:db.JWT_SECRET,event});
  await new Promise((resolve,reject)=>server.once('error',reject).listen(gatewayPort,'127.0.0.1',resolve));
  const appEnv={...system,...db,PORT:String(webPort),HOSTNAME:'127.0.0.1',TELEGRAM_BOT_TOKEN:botToken,
    NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_VOICE_ONLY:'1',
    PATH:[dirname(config.python),dirname(config.ffmpeg),process.env.PATH].join(';')};
  for(const k of Object.keys(appEnv))if(k!=='PATH' && k.toUpperCase()==='PATH')delete appEnv[k];
  let failures=0, ticks=0, retryTunnel=0, online=false;
  while(!stopping){
    if(existsSync(join(state,'stop.request')))return shutdown();
    if(!web || !children.has(web)){
      const root=join(import.meta.dirname,'web');
      web=launch('web',process.execPath,[phone?join(root,'apps/web/server.js'):join(root,'server.js')],appEnv);
      failures=0;
      await delay(2500);
    }
    if(!await healthy()){
      if(++failures>=3){web.kill();event('Web probe failed, restarting');}
      status('starting');
    }else{
      failures=0;
      if(process.argv.includes('--local-check')){
        status('local');
      }else if(!tunnel || !children.has(tunnel)){
        if(Date.now()>=retryTunnel){
          tunnel=launch('ngrok',join(base,'ngrok.exe'),['http','http://127.0.0.1:'+gatewayPort,
            '--url','https://'+host,'--inspect=false','--log=false','--config',config.ngrokConfig],system);
          retryTunnel=Date.now()+30000;
        }
      }
      if(!process.argv.includes('--local-check')){
        if(ticks%3===0 || !online) online=await endpointOnline();
        status(online&&children.has(tunnel)?'running':'reconnecting');
      }
    }
    if(++ticks%6===0 && !await databaseOnline(db.DATABASE_URL)){
      try{ await startDatabase(); event('Database restarted'); }catch{ event('Database recovery pending'); }
    }
    for(let i=0;i<5 && !existsSync(join(state,'stop.request'));i++)await delay(1000);
  }
}

main().catch(async e=>{
  event('Startup failed '+String(e.code||e.name).replace(/[^a-z0-9_]/gi,'').slice(0,42));
  for(const child of children)child.kill();
  server?.close();
  process.exit(1);
});
