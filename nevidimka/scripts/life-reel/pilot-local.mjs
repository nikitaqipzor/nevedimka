// Local-only preview. No bot calls, dev auth, public tunnel, publisher or shared .env.
import { createServer } from "node:https";
import { networkInterfaces } from "node:os";
import { X509Certificate, randomBytes } from "node:crypto";
import { readFile, access } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawn } from "node:child_process";
import { openDesk } from "./pilot-desk.mjs";
import { pilotDb, store, lockStore, expire } from "./pilot-db.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const [address,folder,pgTools,openssl]=process.argv.slice(2);
const ip=Object.values(networkInterfaces()).flat().find(v=>v?.address===address);
if (!ip || !/^192\.168\.\d+\.\d+$/.test(address) || ip.netmask!=="255.255.255.0")
  throw Error("Choose this PC's private 192.168.x.x/24 LAN address");
const subnet=address.substring(0,address.lastIndexOf(".")+1);
const host=address+":3460", origin="https://"+host;
const web=join(resolve(folder),"apps/web");
const safePath=/^\/(?:studio\/reel|api\/(?:studio\/reel|auth\/miniapp)|reel-180\.png|manifest\.json|icons\/[\w.-]+|_next\/static\/[a-zA-Z0-9_/.%()\[\]~-]+)$/;

let worker, server, preview, control, timer;
let phase="start";
async function run() {
  await access(join(web,".next","BUILD_ID"));
  await lockStore();
  const key=join(store,address+"-lan.key"),cert=join(store,address+"-lan.crt");
  phase="certificate";
  if(!existsSync(cert))
    execFileSync(openssl,["req","-x509","-newkey","rsa:2048","-nodes","-sha256","-days","14",
      "-subj","/CN="+address,"-addext","subjectAltName=IP:"+address+",IP:127.0.0.1","-addext","basicConstraints=critical,CA:FALSE",
      "-addext","extendedKeyUsage=serverAuth","-keyout",key,"-out",cert],{windowsHide:true,stdio:"ignore"});
  const tls={key:await readFile(key),cert:await readFile(cert)};
  const certificate=new X509Certificate(tls.cert);
  if(Date.parse(certificate.validTo)<=Date.now() || !certificate.checkIP(address)) throw Error("certificate");
  phase="database";
  const db=await pilotDb(pgTools);
  await expire(db);
  timer=setInterval(()=>expire(db).catch(()=>console.warn("retention failed")),30000);
  const clean=Object.fromEntries(Object.entries(process.env).filter(([k])=>
    /^(path|pathext|systemroot|windir|userprofile|localappdata|appdata|programfiles|programdata|comspec|homedrive|homepath|number_of_processors|processor_architecture)$/i.test(k)));
  clean.TEMP=clean.TMP=join(store,"temp");
  phase="worker";
  worker=spawn(process.execPath,[join(root,"apps/worker/dist/reel-runner.js")],{
    cwd:root,windowsHide:true,stdio:["ignore","pipe","pipe"],
    env:{...clean,NODE_ENV:"test",DATABASE_URL:db.worker},
  });
  worker.stderr.on("data",()=>console.warn("worker warning"));
  worker.stdout.on("data",data=>{
    if(data.includes('"event":"ready"')) console.log("render ready");
  });
  worker.once("exit",()=>{console.warn("worker stopped");process.exit(1);});
  await new Promise((ok,fail)=>{
    const timer=setTimeout(()=>fail(Error("timeout")),110000);
    worker.stdout.on("data",data=>{
      if(data.includes('"event":"started"')){clearTimeout(timer);ok();}
    });
  });
  phase="web";
  process.chdir(web);
  Object.assign(process.env,clean,{
    NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",DATABASE_URL:db.browser,
    OWNER_TELEGRAM_ID:"local-reel-owner", REELS_PILOT_USER_ID:db.id, REELS_PILOT_ORIGIN:origin,
    REELS_PAIR_DIR:join(store,"codes"),REELS_LOCAL_ONLY:"1",ALLOW_DEV_AUTH:"false",
    JWT_SECRET:randomBytes(48).toString("base64url"),
  });
  // Avoid using a bot token inherited from the invoking shell.
  delete process.env.TELEGRAM_BOT_TOKEN;
  const next=(await import("next")).default;
  const app=next({dev:false,dir:web,hostname:address,port:3460});
  await app.prepare();
  const handler=app.getRequestHandler();
  phase="listen";
  const activity={network:false,secure:false,editor:false};
  const remote=socket=>socket.remoteAddress!==address && socket.remoteAddress?.startsWith(subnet);
  const accept=async(req,res)=>{
    const pc=req.socket.localAddress==="127.0.0.1";
    const expected=pc?"127.0.0.1:3460":host;
    const path=req.url?.split("?")[0]||"";
    const post=req.method==="POST";
    const allowed=(pc ? req.socket.remoteAddress==="127.0.0.1" : String(req.socket.remoteAddress).startsWith(subnet)) && req.headers.host===expected &&
      safePath.test(path) && !/\.\.|%2e|%2f|%5c|%25/i.test(path) &&
      (post ? path.startsWith("/api/") && req.headers.origin==="https://"+expected :
        ["GET","HEAD"].includes(req.method)) && !req.headers["x-middleware-subrequest"] &&
      !req.headers["x-invoke-path"] && !req.headers["x-matched-path"] && !req.headers["x-forwarded-host"];
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("X-Frame-Options","DENY");
    res.setHeader("Content-Security-Policy","default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
    if(!allowed){res.writeHead(404);res.end();return;}
    if(remote(req.socket) && path==="/studio/reel" && req.method==="GET")
      res.once("finish",()=>{if(res.statusCode===200)activity.editor=true;});
    if(post && (!(Number(req.headers["content-length"])>0) || Number(req.headers["content-length"])>
       (path==="/api/auth/miniapp" ? 16384 : 151*1024*1024))){res.writeHead(413);res.end();return;}
    try {await handler(req,res);} catch {if(!res.headersSent)res.writeHead(500);res.end();}
  };
  server=createServer({...tls,minVersion:"TLSv1.2"},accept);
  server.on("connection",socket=>{if(remote(socket))activity.network=true;});
  server.on("secureConnection",socket=>{if(remote(socket))activity.secure=true;});
  preview=createServer({...tls,minVersion:"TLSv1.2"},accept);
  preview.on("error",()=>stop(1));
  preview.listen(3460,"127.0.0.1");
  server.requestTimeout=300000;
  server.on("error",()=>stop(1));
  server.listen(3460,address,()=>console.log("private preview ready"));
  control=openDesk(origin+"/studio/reel",certificate.fingerprint256,tls.cert,activity);
  control.on("error",()=>stop(1));
}
function stop(status){
  clearInterval(timer);
  server?.close();
  preview?.close();
  control?.close();
  worker?.kill();
  process.exit(status);
}
process.on("SIGTERM",()=>stop(0));
process.on("SIGINT",()=>stop(0));
run().catch(err=>{console.warn("startup failed",phase,err.code||err.name);stop(1);});

