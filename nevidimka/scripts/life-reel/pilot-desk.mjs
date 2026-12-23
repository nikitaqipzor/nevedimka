import { createServer } from "node:http";
import { get } from "node:https";
import { createHash, randomInt } from "node:crypto";
import { readdir, unlink, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import { store } from "./pilot-db.mjs";

const codes=join(store,"codes");
const desk="127.0.0.1:3461";

function qr(address) {
  // Optional offline QR available with npm on Windows. Never encode credentials.
  try {
    const require=createRequire(import.meta.url);
    const QR=require(join(dirname(process.execPath),"node_modules/npm/node_modules/qrcode-terminal/vendor/QRCode"));
    const code=new QR(-1,1);
    code.addData(address);
    code.make();
    const n=code.getModuleCount();
    let cells="";
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)
      if(code.isDark(y,x)) cells+="M"+x+" "+y+"h1v1h-1z";
    return `<svg viewBox="-4 -4 ${n+8} ${n+8}" width="216" height="216" shape-rendering="crispEdges" aria-label="QR адреса студии"><rect x="-4" y="-4" width="100%" height="100%" fill="white"/><path d="${cells}"/></svg>`;
  } catch {return "";}
}

async function issue() {
  for(const item of await readdir(codes)) {
    if(/^once-[0-9a-f]{64}$/.test(item)) await unlink(join(codes,item)).catch(()=>{});
  }
  const code=String(randomInt(10**12)).padStart(12,"0");
  await writeFile(join(codes,"once-"+createHash("sha256").update(code).digest("hex")),"",{flag:"wx"});
  return code.match(/.{4}/g).join(" ");
}

function localCheck(address, ca) {
  return new Promise(resolve => {
    const req=get(address, { ca, agent:false }, response => {
      response.resume();
      resolve(response.statusCode===200);
    });
    const timer=setTimeout(()=>req.destroy(),2400);
    req.on("close",()=>clearTimeout(timer));
    req.on("error",()=>resolve(false));
  });
}

export function openDesk(address, fingerprint, ca, activity) {
  const svg=qr(address);
  return createServer(async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
    res.setHeader("Referrer-Policy","same-origin");
    if(req.headers.host!==desk || req.url!=="/" || (req.method!=="GET" &&
      !(req.method==="POST" && req.headers.origin==="http://"+desk && req.headers["sec-fetch-site"]==="same-origin"))){
      res.writeHead(403);res.end();return;
    }
    try {
      const ok=await localCheck(address,ca);
      const code=req.method==="POST" ? await issue() : "";
      const received=activity.editor ? "Редактор запрошен с другого устройства." :
        activity.secure ? "Другое устройство установило HTTPS-соединение." :
        activity.network ? "Устройство подключалось к ПК. Загрузка страницы ещё не подтверждена." :
        "С запуска нет подключений других устройств.";
      res.setHeader("Content-Type","text/html; charset=utf-8");
      res.end(`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
      <title>Подключить телефон · Невидимка</title><style>
      *{box-sizing:border-box}body{margin:0;background:#111316;color:#f2efe8;font:16px/1.55 system-ui}
      main{max-width:760px;margin:7vh auto;padding:25px}h1{font-size:clamp(27px,5vw,42px);line-height:1.2;margin:12px 0 24px}
      small,a{color:#dfbf82}small{letter-spacing:.11em}section{display:flex;gap:30px;flex-wrap:wrap;align-items:center}
      article{flex:1;min-width:260px}p{color:#cecac3}strong{display:block;font:600 30px monospace;letter-spacing:2px}
      button{font:600 16px system-ui;border:none;cursor:pointer;background:#deb979;color:#111316;padding:14px 26px;border-radius:9px}
      details{margin-top:25px;border-top:1px solid #42464b;padding-top:14px;color:#aeafb1}code{overflow-wrap:anywhere}
      </style><main><small>НЕВИДИМКА / СТУДИЯ</small><h1>Открой студию на телефоне</h1>
      <p role="status" style="color:${ok?"#98dfba":"#ffc684"}">${ok?"ПК открыл студию по адресу домашней сети.":"ПК не смог открыть студию по адресу домашней сети. Проверь разрешения для домашней сети в VPN."}</p>
      <p>${received} <a href="/">Проверить снова</a></p>
      <section>${svg}<article>Подключи телефон к той же сети Wi-Fi, что и компьютер. Сканируй QR-код камерой или открой ссылку.
      <p><a href="${address}" target="_blank" rel="noreferrer">${address}</a></p>
      ${code?'<strong>'+code+'</strong><p>Код на 10 минут для одного входа. Никому его не передавай.</p>':""}
      <form method="post"><button>${code?"Заменить код":"Получить код"}</button></form></article></section>
      <details open><summary>Проверка локального сертификата</summary>
      <p>Сертификат выпущен на этом ПК. Если браузер предупреждает о нём, перед входом сверь адрес и отпечаток SHA-256. Если сверить их нельзя, не вводи код. Не устанавливай корневые сертификаты и не отключай защиту браузера.</p>
      <code>${fingerprint}</code></details>
      <p>Если микрофон недоступен, запиши голос диктофоном и выбери запись в студии. Файлы хранятся на этом ПК до 24 часов с момента сохранения версии.</p></main></html>`);
    } catch {res.writeHead(503);res.end();}
  }).listen(3461,"127.0.0.1");
}

