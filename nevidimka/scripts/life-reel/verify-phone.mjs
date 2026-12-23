// Run only against the local isolated pilot with public synthetic test clips.
import assert from "node:assert/strict";
import { X509Certificate, createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { store } from "./pilot-db.mjs";

const dir=resolve(process.argv[2]);
const cert=new X509Certificate(readFileSync(join(store,process.argv[3]+"-lan.crt")));
const pin=createHash("sha256").update(cert.publicKey.export({format:"der",type:"spki"})).digest("base64");
const origin="https://127.0.0.1:3460",desk="http://127.0.0.1:3461";
const mic=process.argv.includes("--mic");
const out=join(dir,mic?"recorded":"uploaded");
const browser=await chromium.launch({headless:true,channel:"chrome",args:[
  "--ignore-certificate-errors-spki-list="+pin,
  "--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream",
  "--use-file-for-fake-audio-capture="+join(dir,"speech.wav")+"%noloop",
]});
let stage="opening";
const counts={external:0,errors:0};
try {
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,
    permissions:["microphone"],serviceWorkers:"block"});
  await ctx.route("**/*",r=>{
    const u=new URL(r.request().url());
    if([origin,desk].includes(u.origin)||u.protocol==="blob:")return r.continue();
    counts.external++;
    return r.abort();
  });
  const pc=await ctx.newPage();
  pc.setDefaultTimeout(6000);
  await pc.setViewportSize({width:1100,height:800});
  await pc.goto(desk);
  await pc.screenshot({path:out+"-desk.png"});
  const page=await ctx.newPage();
  page.on("pageerror",()=>counts.errors++);
  page.on("response",r=>{if(r.status()>=400) console.log(r.request().method(),new URL(r.url()).pathname,r.status());});
  page.setDefaultTimeout(14000);
  await page.goto(origin+"/studio/reel");
  const btn=name=>page.getByRole("button",{name,exact:true});
  const codeBox=page.getByLabel("Одноразовый код");
  await codeBox.waitFor();
  await page.screenshot({path:out+"-pair.png"});
  stage="authorization";
  const status=await page.evaluate(async()=>Promise.all(["/api/studio/reel","/api/studio","/api/journal"].map(async p=>
    (await fetch(p,{headers:{"x-reel":"local"}})).status)));
  assert.deepEqual(status,[401,404,404]);
  await pc.getByRole("button",{name:"Получить код"}).click();
  const code=(await pc.locator("strong").innerText()).replaceAll(" ","");
  stage="sign in";
  await pc.close();
  await codeBox.fill(code);
  await btn("Открыть студию").click();
  const ready=page.locator("fieldset:enabled");
  await ready.waitFor();
  stage="replay";
  const replay=await browser.newContext();
  const repeated=await replay.request.post(origin+"/api/auth/miniapp",{
    headers:{"sec-fetch-site":"same-origin",origin},data:{code},
    // HTTP client uses the test certificate as its only supplementary CA.
  });
  await replay.close();
  assert.equal(repeated.status(),401);
  stage="upload";
  await page.screenshot({path:out+"-start.png"});
  if(await btn("Новый ролик").isVisible()){
    if(!process.argv.includes("--new-test"))throw Error("occupied");
    page.once("dialog",d=>d.accept());
    await btn("Новый ролик").click();
  }
  await page.locator('input[accept*="video/mp4"]').setInputFiles(["one.mp4","two.mp4"].map(f=>join(dir,f)));
  if(mic){
    stage="recording";
    await btn("Записать голос").click();
    const stop=page.getByRole("button",{name:/Остановить запись/});
    await stop.waitFor();
    await page.waitForTimeout(13900);
    await stop.click();
  } else {
    await page.locator('input[accept*="audio/"]').setInputFiles(join(dir,"note.ogg"));
  }
  await page.locator("audio").waitFor();
  await page.screenshot({path:out+"-clips.png",fullPage:true});
  stage="speech";
  await btn("Собрать сценарий по голосу").click();
  const phrase=page.getByLabel("Фраза 1",{exact:true});
  await Promise.race([phrase.waitFor({timeout:120000}),page.locator('p[role="alert"]').first().waitFor({timeout:120000})]);
  if(!await phrase.isVisible()){
    console.log("UI", (await page.locator('p[role="alert"]').first().innerText()).slice(0,140));
    throw Error("speech");
  }
  const first=await phrase.inputValue();
  assert.ok(first.length>2);
  await phrase.fill(first.replace(/\.$/,"")+"!");
  await page.screenshot({path:out+"-plan.png"});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  stage="render";
  await btn("Смонтировать Reels").click();
  const video=page.locator("video[controls]").first();
  await Promise.race([video.waitFor({timeout:180000}),page.locator('p[role="alert"]').first().waitFor({timeout:180000})]);
  if(!await video.isVisible()){
    console.log("UI",(await page.locator('p[role="alert"]').first().innerText()).slice(0,140));
    throw Error("render");
  }
  stage="playback";
  await video.evaluate(async v=>{v.muted=true;await v.play()});
  await page.waitForFunction(()=>document.querySelector("video[controls]")?.currentTime>1);
  await video.evaluate(v=>v.pause());
  await page.screenshot({path:out+"-result.png",fullPage:true});
  const [file]=await Promise.all([page.waitForEvent("download"),page.getByText("Скачать MP4",{exact:true}).click()]);
  await file.saveAs(out+".mp4");
  assert.ok(existsSync(out+".mp4"));
  await page.reload();
  await video.waitFor({timeout:30000});
  assert.deepEqual(counts,{external:0,errors:0});
  console.log("OK",mic?"microphone":"audio upload","login, replay rejection, edit, playback, download, resume",counts);
} catch(e){
  console.error("failed at",stage,e.name,e.code??"",counts);
  process.exitCode=1;
} finally {await browser.close();}
