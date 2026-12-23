// Start a previously built local pilot once. Never downloads tools or changes network settings.
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { join } from "node:path";
const root=fileURLToPath(new URL("../../",import.meta.url));
const desk="http://127.0.0.1:3461/";
async function ready(){
  try {
    const r=await fetch(desk,{redirect:"error",signal:AbortSignal.timeout(1500)});
    return r.ok && (await r.text()).includes("Подключить телефон · Невидимка");
  } catch {return false;}
}
async function start() {
  if(await ready()) return;
  const lan=Object.values(networkInterfaces()).flat().filter(ip=>
    ip && !ip.internal && ip.netmask==="255.255.255.0" && ip.address.startsWith("192.168."));
  if(lan.length!==1) throw Error("Нужен один активный адрес домашней сети 192.168.x.x/24.");
  const child=spawn(process.execPath,[
    join(root,"scripts/life-reel/pilot-local.mjs"),lan[0].address,...process.argv.slice(2),
  ],{cwd:root,detached:true,windowsHide:true,stdio:"ignore"});
  child.unref();
  for(let i=0;i<90;i++){
    await wait(1500);
    if(await ready())return;
    if(child.exitCode!==null)break;
  }
  throw Error("Стенд не запущен. Проверь сборку, сертификат и доступность локальной базы.");
}
try {
  await start();
  console.log(desk);
  if(!process.argv.includes("--check"))
    spawn("explorer.exe",[desk],{detached:true,stdio:"ignore",windowsHide:true}).unref();
} catch(e) {
  console.warn(e.message);
  process.exitCode=1;
}

