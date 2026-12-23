// Offline ocean loop. Each worker projects one frame of the same periodic wave field.
const {sin,cos,PI,exp,floor,max,min,sqrt,hypot}=Math;
const W=+process.argv[2],H=+process.argv[3],Y=Math.round(H*.425),fx=W*1.32,sun=.68;
const clamp=x=>max(0,min(x,1)),smooth=x=>(x=clamp(x),x*x*(3-2*x));
function hash(x,y){let s=x*4901837+y*1305131;s=Math.imul(s^(s>>>13),1274126177);return ((s^(s>>>16))&65535)/65535}
function noise(x,y){
 const i=floor(x),j=floor(y),u=smooth(x-i),v=smooth(y-j);
 return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v;
}
function fbm(x,y){
 let v=0,k=.52;
 for(let i=0;i<8;i++){v+=noise(x,y)*k;x=x*2.13+72;y=y*2.03+19;k*=.49}
 return v;
}
const mix=(a,b,w)=>a.map((v,i)=>v+(b[i]-v)*clamp(w));
function sky(x,y){
 const h=y/Y,dx=x-sun,dy=(y-Y)/W+.145,r=hypot(dx,dy);
 let col=mix([15,38,61],[88,122,140],h*1.7);
 col=mix(col,[211,166,144],smooth((h-.4)*2.15));
 col=mix(col,[255,177,114],smooth((h-.77)*4.4));
 const u=x*3.4+8,v=h*6.2,detail=fbm(u,v),b=fbm(u*.84,v*3+detail*1.75),c=fbm(u*.65+21,v*4.7+b*1.4+detail*.72);
 const density=smooth((.55*c+.45*b-.42)*6)*smooth((h-.15)*3);
 col=mix(col,[53,61,83],density*(.82-.4*h));
 col=col.map((s,i)=>s+[255,126,72][i]*((.18*b+.38*max(0,c-.43))*h*h));
 col=mix(col,[255,184,108],.75*exp(-r*4));
 col=col.map((s,i)=>s+[255,173,100][i]*(.5*exp(-r*8)+.95*exp(-r*25)));
 col=mix(col,[255,255,240],smooth((.054-r)*W));
 for(let i=0;i<4;i++){
  const t=i%2?1-x:x,d=max(0,[.88,.52,.47,.16][i]-t);
  const relief=fbm(t*(6+i*2),i*12.1+6);
  const hill=((.48+relief*.85)*d*(.4+.19*i)+relief*.08)*smooth(d*6);
  const top=Y-W*hill*.42+W*.01*i;
  if(d>0&&y>=top&&y<=Y+W*.01*i){
   const dark=[[162,117,111],[117,91,93],[63,65,77],[25,39,53]][i];
   col=mix(dark,[249,157,101],.47*exp(-r*4)+.1*(y-top)/(.01*W+W*hill));
   col=col.map(v=>v+10*(fbm(60*x-y/W*8,y/W*7)-.5));
  }
 }
 return col;
}
const waves=Array.from({length:39},(_,i)=>{
 const k=1.1*1.19**i,a=(hash(67,i)-.5)*2.45;
 return {kx:k*sin(a),kz:k*cos(a),amp:(.022+.019*hash(i,81))*1.018**(-i)/k,phase:hash(i,71)*2*PI,speed:Math.round(sqrt(k)*2.6)*2*PI};
});
function background(){
 const rgb=new Uint8ClampedArray(W*H*3);
 for(let y=0;y<=Y+.035*W;y++)for(let x=0;x<W;x++){
  const c=sky(x/W,y),grain=4*hash(x,y)-2;
  for(let i=0;i<3;i++)rgb[3*(y*W+x)+i]=c[i]+grain;
 }
 return rgb;
}
function sea(bg,time){
 const pixels=bg.slice(),height=new Float64Array(W),nx=height.slice(),nz=height.slice(),prev=new Int32Array(W).fill(Y-1);
 for(let p=.5;p<(H-Y)*1.18;p+=.66){
  const z=fx/p,tilt=p/fx;
  height.fill(0);nx.fill(0);nz.fill(0);
  for(const w of waves){
   const fade=clamp(1.5-w.kz*z*z/fx*.21);if(fade<=0&&w.amp<.008)continue;
   const phase=z*(w.kz-w.kx*W*.5/fx)+w.phase+w.speed*time;
   let sn=sin(phase),cs=cos(phase);const s=sin(w.kx/p),c=cos(w.kx/p),a=w.amp*(.12+.88*fade);
   for(let j=0;j<W;j++){
    height[j]+=sn*a;nx[j]-=cs*w.kx*a;nz[j]-=cs*w.kz*a;
    const next=sn*c+cs*s;cs=cs*c-sn*s;sn=next;
   }
  }
  for(let x=0;x<W;x++){
   const y=Y+floor(p*(1-height[x]));
   if(y>=H||y<Y)continue;
   const dx=x/W-sun,ax=nx[x],az=nz[x],reflected=tilt-2*(az+ax*(x-W*.5)/fx);
   const shimmer=exp(-dx*dx*6),a=clamp(tilt*1.5),b=clamp(reflected*3.2),c=clamp((reflected-.25)*2);
   const d=shimmer*exp(-((reflected-.1)**2)*25)*.85,e=smooth((reflected+.03)*9)*(.22+.68*exp(-tilt*3.3));
   const glint=((dx*.74+ax*(reflected+tilt))/.049)**2+((reflected-.11)/.047)**2;
   const hot=(1.8*exp(-glint*.82)+.36*exp(-glint*.13))*(.72+.28*exp(-tilt*3));
   const haze=.77*exp(-tilt*12)*(.56+.44*shimmer);
   const idx=(y*W+x)*3,prior=prev[x];
   for(let i=0;i<3;i++){
    const deep=[19,43,58][i]*(1-a)+[5,22,32][i]*a;
    let light=[197,145,129][i]*(1-b)+[74,109,133][i]*b;
    light=light*(1-c)+[43,66,86][i]*c;
    light=light*(1-d)+[255,162,89][i]*d;
    let tone=deep*(1-e)+light*e+[255,169,76][i]*hot;
    tone=tone*(1-haze)+([137,120,112][i]+[94,48,9][i]*shimmer)*haze;
    if(y<Y+W*.03&&bg[idx]<142&&bg[idx]>0)tone=bg[idx+i];
    const last=pixels[(prior*W+x)*3+i];
    for(let yy=prior+1;yy<y;yy++)pixels[(yy*W+x)*3+i]=last+(tone-last)*(yy-prior)/(y-prior);
    pixels[idx+i]=tone;
   }
   prev[x]=y;
  }
 }
 return pixels;
}
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
if(!isMainThread){
 parentPort.on('message',i=>{
  const pixels=sea(workerData.bg,i/workerData.total);
  parentPort.postMessage({i,pixels},[pixels.buffer]);
 });
}else{
 const total=+process.argv[4]||1,bg=background();
 if(total===1)process.stdout.write(sea(bg,0));
 else{
  let next=0,done=0;
  const pending=new Map();
  const enc=require('node:child_process').spawn('ffmpeg',['-v','error','-y','-f','rawvideo','-pixel_format','rgb24','-video_size',W+'x'+H,'-framerate',String(total/10),'-i','-','-an','-c:v','libx264','-pix_fmt','yuv420p','-preset','fast','-threads','6','-crf','18','-movflags','+faststart',process.argv[5]],{stdio:['pipe','ignore','inherit']});
  enc.on('exit',status=>{process.exitCode=status||0});
  for(let j=0;j<Math.min(10,total);j++){
   const w=new Worker(__filename,{workerData:{bg,total},argv:process.argv.slice(2)});
   w.on('message',frame=>{
    pending.set(frame.i,{w,...frame});
    while(pending.has(done)){
     const item=pending.get(done);pending.delete(done++);
     enc.stdin.write(item.pixels,()=>{if(next<total)item.w.postMessage(next++);else item.w.terminate()});
    }
    if(done===total)enc.stdin.end();
   });w.postMessage(next++);
  }
 }
}
