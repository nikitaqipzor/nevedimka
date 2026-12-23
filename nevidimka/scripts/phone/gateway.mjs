// Dedicated owner-only entrypoint for the isolated phone test stand.
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { jwtVerify } from 'jose';
import { validateInitData } from './telegram.cjs';

const pages = new Set(['/', '/today', '/path', '/journal', '/more', '/mentor', '/ideas',
  '/capsules', '/settings', '/profile-map', '/onboarding', '/circles', '/skills', '/story',
  '/analytics', '/studio', '/studio/video', '/studio/history', '/studio/x']);
const assets = new Set(['/manifest.json','/icons/icon-192.png','/icons/icon-512.png','/offline.html']);
const endpoints = new Set(['today','journal','path','mentor','settings','settings/channel','settings/export',
  'settings/delete','analytics','analytics/insights','skills','skills/insights','profile-map','profile-map/history',
  'profile-map/suggest','capsules','ideas','ideas/incubator','ideas/incubator/dictation','circles','circles/reports',
  'circles/reports/media','story','story/entries','story/exports','story/schedule','studio','video','content',
  'publications','social'].map(k=>'/api/'+k));
const login='/api/auth/miniapp';
const nested=/^\/(?:studio(?:\/video|\/history)?|api\/(?:content|publications|story\/media))\/[\da-f-]{36}$/i;
const media=/^\/api\/(?:capsules\/[\da-f-]{36}\/(?:open|analyze|media)|video\/[\da-f-]{36}\/file)$/i;

export function gateway({host, owner, botToken, jwt, event, upstreamPort=43973}) {
  const key = new TextEncoder().encode(jwt);
  const server = createServer({requestTimeout:120000, headersTimeout:12000},async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Permissions-Policy','microphone=(self), camera=()');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Strict-Transport-Security','max-age=86400');
    const reject = (code,message='Недоступно')=>{
      res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify({message}));
    };
    try {
      const path=req.url.split('?')[0],method=req.method;
      if(req.headers.host!==host || !['GET','HEAD','POST','PATCH','PUT','DELETE'].includes(method))return reject(404);
      const get=method==='GET'||method==='HEAD';
      const isLogin=path===login && method==='POST';
      const resource=assets.has(path) || /^\/_next\/static\/[\w/.-]+\.(?:css|js|woff2|png|svg)$/.test(path.replace(/%5[bBdD]/g,'_').replace(/[\[\]]/g,'_'));
      if(path.includes('..') || !((get && (resource||pages.has(path))) || isLogin || endpoints.has(path) ||
         (nested.test(path) && (get || path.startsWith('/api/'))) || media.test(path)))return reject(404);
      // Only the static sign-in shell and compiled resources are public.
      const headers={};
      const cookie=req.headers.cookie?.match(/(?:^|;\s*)nevidimka_session=([^;]+)/)?.[1];
      if(!isLogin && !(get&&(path==='/settings'||resource))){
        const loginData=cookie && await jwtVerify(cookie,key,{algorithms:['HS256']}).catch(()=>null);
        if(!loginData || loginData.payload.telegramId!==owner || typeof loginData.payload.userId!=='string')
          return reject(401,'Откройте «Невидимку» из личного меню Telegram.');
        headers.cookie='nevidimka_session='+cookie;
      }
      for(const k of ['rsc','next-router-state-tree','next-router-prefetch','next-url','range'])
        if(req.headers[k])headers[k]=req.headers[k];
      let body;
      if(!get){
        if(req.headers.origin!=='https://'+host || req.headers['sec-fetch-site']!=='same-origin')return reject(403);
        headers.origin=req.headers.origin;
        headers['sec-fetch-site']='same-origin';
        const type=req.headers['content-type']||'';
        if(isLogin&&!/^application\/json(?:;|$)/i.test(type))return reject(415);
        if(type)headers['content-type']=type;
        const limit=isLogin?16384:32*1024*1024;
        if(Number(req.headers['content-length'])>limit)return reject(413);
        let size=0;const chunks=[];
        for await(const chunk of req){
          size+=chunk.length;if(size>limit)return reject(413);
          chunks.push(chunk);
        }
        if(size)body=Buffer.concat(chunks);
        if(isLogin){
          try {
            const initData=JSON.parse(body.toString('utf8')).initData;
            if(typeof initData!=='string'||String(validateInitData(initData,botToken,600).user.id)!==owner)throw Error();
            body=Buffer.from(JSON.stringify({initData}));
          } catch{return reject(403,'Откройте приложение из личного чата владельца с ботом.');}
        }
      }
      const response=await fetch('http://127.0.0.1:'+upstreamPort+req.url,{
        method,headers,body,redirect:'manual',signal:AbortSignal.timeout(125000)
      });
      for(const k of ['content-type','content-disposition','accept-ranges','content-range','vary','x-nextjs-stale-time']){
        const v=response.headers.get(k);if(v)res.setHeader(k,v);
      }
      if(isLogin && response.ok){
        const set=response.headers.get('set-cookie');
        if(set)res.setHeader('Set-Cookie',set);
      }
      if(path==='/api/settings/delete' && response.ok)
        res.setHeader('Set-Cookie','nevidimka_session=; HttpOnly; Secure; SameSite=None; Max-Age=0; Path=/');
      if(response.status>=500 || isLogin)event(path+' '+response.status);
      res.writeHead(response.status);
      if(!response.body)return res.end();
      Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res);
    }catch{if(!res.headersSent)reject(503,'Стенд перезапускается.');else res.destroy();}
  });
  server.maxConnections=60;
  return server;
}
