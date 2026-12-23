import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { get } from "node:https";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import {store} from "./pilot-db.mjs";

const ip=process.argv[2];
assert.ok(ip?.startsWith("192.168.") && Object.values(networkInterfaces()).flat().some(a=>a.address===ip));
const ca=readFileSync(join(store,ip+"-lan.crt"));
async function status(host) {
  return new Promise(resolve=>{
    const req=get({hostname:host,port:3460,ca,path:"/studio/reel",timeout:3000},res=>{
      res.resume();
      resolve(res.statusCode);
    });
    req.on("timeout",()=>req.destroy());
    req.on("error",e=>resolve(e.code));
  });
}
const pc=await status("127.0.0.1"),lan=await status(ip);
console.log({pc,lan});
const page=await (await fetch("http://127.0.0.1:3461/")).text();
assert.equal(pc,200);
assert.ok(page.includes(lan===200 ? "ПК открыл студию по адресу домашней сети" : "ПК не смог открыть студию по адресу домашней сети"), "connection page must report the local HTTPS check");
assert.equal(lan,200,"the local network listener should serve the editor");

