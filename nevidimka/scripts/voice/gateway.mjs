import { createServer } from 'node:http';
import { jwtVerify } from 'jose';
import { validateInitData } from './telegram.cjs';

const login='/api/auth/miniapp';
const inbox='/api/ideas';
const save=inbox+'/incubator';
const dictate=save+'/dictation';

export function gateway({host, owner, botToken, jwt, event}) {
  const key = new TextEncoder().encode(jwt);
  const server = createServer({requestTimeout:30000,headersTimeout:10000},async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Permissions-Policy','microphone=(self), camera=()');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Strict-Transport-Security','max-age=86400');
    function error(status,message='Недоступно.') {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify({message}));
    }
    try {
      const path=req.url.split('?')[0];
      const post=req.method==='POST';
      const get=req.method==='GET';
      const page=get && (path==='/ideas' || /^\/_next\/static\/[a-zA-Z0-9_/-]+\.(?:js|css|woff2|svg|png)$/.test(path));
      if (req.headers.host!==host || !(page || (get && path===inbox) || (post && [save,login,dictate].includes(path)))) return error(404);
      const headers={};
      if(post){
        if(req.headers.origin!=='https://'+host || req.headers['sec-fetch-site']!=='same-origin') return error(403);
        headers['sec-fetch-site']=req.headers['sec-fetch-site'];
        headers.origin=req.headers.origin;
        const type=req.headers['content-type']?.split(';')[0].trim()??'';
        if(path===dictate ? !type.startsWith('audio/') : type!=='application/json') return error(415);
        headers['content-type']=type;
      }
      if(!page && path!==login){
        const cookie=req.headers.cookie?.match(/(?:^|;\s*)nevidimka_session=([^;]+)/)?.[1];
        const user=cookie && await jwtVerify(cookie,key,{algorithms:['HS256']}).catch(()=>null);
        if(!user || user.payload.telegramId!==owner) return error(401,'Заново открой диктовку через меню бота.');
        headers.cookie='nevidimka_session='+cookie;
      }
      let body;
      if(post){
        const limit=path===dictate?6291456:16384;
        if(Number(req.headers['content-length'])>limit) return error(413);
        const parts=[];let size=0;
        for await(const chunk of req){
          size+=chunk.length;
          if(size>limit) return error(413);
          parts.push(chunk);
        }
        body=Buffer.concat(parts);
        if(path!==dictate){
          let data;
          try {data=JSON.parse(body.toString('utf8'));} catch {return error(400);}
          if(path===login){
            try {
              const identity=validateInitData(data.initData,botToken,600);
              if(String(identity.user.id)!==owner) throw Error();
            } catch {return error(403,'Открой диктовку из личного чата владельца с ботом.');}
          } else if(data?.action!=='save') return error(403);
        }
      }
      const upstream=await fetch('http://127.0.0.1:43963'+path,{method:req.method,headers,body,
        redirect:'error',signal:AbortSignal.timeout(path===dictate?125000:18000)});
      const contentType=upstream.headers.get('content-type');
      if(contentType)res.setHeader('Content-Type',contentType);
      if(path===login && upstream.ok){
        const cookie=upstream.headers.get('set-cookie');
        if(cookie)res.setHeader('Set-Cookie',cookie);
      }
      const result=Buffer.from(await upstream.arrayBuffer());
      if(!page)event(path+' '+upstream.status);
      res.writeHead(upstream.status);
      res.end(result);
    }catch{if(!res.headersSent)error(503,'Диктовка перезапускается. Попробуй ещё раз.');else res.destroy();}
  });
  server.maxConnections=40;
  return server;
}
