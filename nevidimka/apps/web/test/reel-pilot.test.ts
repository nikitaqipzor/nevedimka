import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { POST } from "../src/app/api/auth/miniapp/route";
import { verifySessionToken, SESSION_COOKIE_NAME } from "../src/lib/session";
import { isPilotRequest } from "../src/lib/reelPilot";

const origin = "https://reels.example.test";
const token = randomBytes(32).toString("hex");
const owner = "54321";
const uid = "f0d51a70-d60c-4b88-8bda-3b90c793c54a";
// Isolated node:test process. No real Telegram identifiers, secrets or database connection.
Object.assign(process.env, {
  NODE_ENV:"production", REELS_PILOT_ORIGIN: origin,
  TELEGRAM_BOT_TOKEN:token, JWT_SECRET:randomBytes(32).toString("hex"),
  OWNER_TELEGRAM_ID:owner, REELS_PILOT_USER_ID:uid,
});

function testMessage(id:string, age=0) {
  const data = new URLSearchParams({
    auth_date:String(Math.floor(Date.now()/1000)-age),
    user:JSON.stringify({id:Number(id)}),
  });
  const key = createHmac("sha256","WebAppData").update(token).digest();
  const signature = createHmac("sha256",key)
    .update([...data].map(([k,v])=>k+"="+v).join("\n")).digest("hex");
  data.set("hash",signature);
  return data.toString();
}
function request(initData:string, from=origin) {
  return new NextRequest(origin+"/api/auth/miniapp",{
    method:"POST",headers:{"content-type":"application/json",origin:from,host:new URL(origin).host},
    body:JSON.stringify({initData}),
  });
}

test("pilot accepts a signed Telegram owner and gives only the provisioned account",async()=>{
  const response=await POST(request(testMessage(owner)));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true,pilot:true});
  const cookie=response.cookies.get(SESSION_COOKIE_NAME);
  assert.ok(cookie?.secure && cookie.httpOnly);
  assert.equal(cookie.maxAge,86400);
  assert.deepEqual(await verifySessionToken(cookie.value),{userId:uid,telegramId:owner});
});

test("pilot rejects another account, expired data and other origins",async()=>{
  assert.equal((await POST(request(testMessage("54322")))).status,403);
  assert.equal((await POST(request(testMessage(owner,90000)))).status,401);
  assert.equal((await POST(request(testMessage(owner),"https://elsewhere.example"))).status,403);
  assert.equal(isPilotRequest(new Request(origin,{headers:{host:"other.example"}})),false);
});

