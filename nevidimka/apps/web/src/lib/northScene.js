// The Mini App and the standalone North comparison share this canvas renderer.
const palette={
 dawn:['#91c6dd','#ffdab3','#ffc294','#fff1b2','#be9e9b','#858ca0','#517484','#234e60','#d8ebea'],
 day:['#428cd2','#a1e1f6','#ffe2b3','#fff9c7','#a5b7ca','#6186ad','#3e6490','#163859','#e4faff'],
 dusk:['#37386d','#ad6295','#ff956c','#ffeb9b','#a16282','#77467c','#40356b','#1e1e43','#ffc4cb'],
 night:['#050d22','#142f58','#6a8ab4','#defeff','#426199','#243965','#162544','#090f22','#9cdcef']
};
export function createNorthScene(view,index){
 view.width=800;view.height=520;
 const c=view.getContext('2d');
 if(!c)return null;
 c.scale(2,2);
 let phase='',p,ground,stars,lights,flakes,clouds,seed;
 let curtains;
 const rand=()=> (seed=seed*16807%2147483647)/2147483647;
 const sin=Math.sin,cos=Math.cos;
 function layer(w=800,h=520){
   const a=document.createElement('canvas');a.width=w;a.height=h;const b=a.getContext('2d');b.scale(2,2);return b;
 }
 function grad(ctx,y,y2,colors){
   const g=ctx.createLinearGradient(0,y,0,y2);
   colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));return g;
 }
 function poly(ctx,pts,color){
   ctx.fillStyle=color;ctx.beginPath();for(const [x,y] of pts)ctx.lineTo(x,y);ctx.closePath();ctx.fill();
 }
 function dot(ctx,x,y,r,color){
   ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
 }
 function glow(ctx,x,y,r,col){
   const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');
   ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
 }
 function fir(ctx,x,y,size,col,snow){
   const w=(.09+rand()*.08)*size;
   ctx.fillStyle=col;ctx.fillRect(x-.011*size,y-size,.022*size,size);
   for(let j=1;j<=8;j++){
    const sy=y-size+size*j*.116;
    for(const d of [-1,1]){
     const r=w*d*(.2+.095*j)*(.82+rand()*.35);
     poly(ctx,[[x,sy-size*.22],[x+r*.48,sy-size*.085],[x+r,sy],[x+r*.34,sy-size*.015],[x,sy+size*.05]],col);
     if(snow)poly(ctx,[[x,sy-size*.19],[x+r*.52,sy-size*.085],[x+r,sy],[x+r*.4,sy-size*.055]],p[8]+'a0');
    }
   }
 }
 function ridge(ctx,base,h,off,col,forest=0,limit=260){
   const points=[[0,limit]];let noise=0;
   for(let x=0;x<=400;x++){
    noise=noise*.83+(rand()-.5)*2;
    const y=base+h*(sin((x+off)*.018)+.34*sin((x-off)*.05)+.12*sin(x*.107+off))+noise;
    points.push([x,y]);
    if(forest&&rand()>.36)fir(ctx,x,y+2,3+rand()*forest,col,false);
   }
   points.push([400,limit]);poly(ctx,points,col);
 }
 function peak(ctx,x,y,size,base,shadow){
   // Serrated outline and two differently lit faces.
   let prev=[x,y],noise=0;
   for(const d of [-1,1]){
    const side=[[x,y]];prev=[x,y];
    for(let j=1;j<=95;j++){
      noise=noise*.77+(rand()-.5)*.024;
      const a=j/95;
      const X=x+d*size*(a*1.4+.05*sin(a*8)),Y=y+size*(a+noise+sin(16*a)*.025);
      side.push([X,Y]);prev=[X,Y];
    }
    const border=[[x+size*.11,y+size*.77],[x-size*.03,y+size*.54],[x+size*.05,y+size*.38],[x+size*.01,y+size*.25]];
    poly(ctx,[...side,[prev[0],y+size],[x,y+size],...border],d>0?shadow:base);
    const ice=d<0?(phase==='dusk'?'#ffb389':phase==='night'?'#b6d5fb':'#fff6dd'):p[8]+'94';
    let edge=[];
    for(let j=44;j>=1;j-=2){
     const q=side[j],z=(.1+rand()*.38)*size*(1-j/46);
     edge.push([q[0]-(q[0]-x)*.09,q[1]+z]);
    }
    poly(ctx,[...side.slice(0,45),...edge],ice);
    for(let j=8;j<88;j+=4){
     const a=side[j],b=side[j+4];
     poly(ctx,[a,b,[a[0]+size*(rand()-.5)*.28,a[1]+size*.3]],rand()>.4?'#ffffff1c':'#182b521a');
    }
   }
 }
 function city(ctx){
   ridge(ctx,182,12,54,p[4],0,213);
   for(let j=0;j<3;j++){
    for(let x=-6;x<405;){
      const w=7+rand()*19;
      const h=12+rand()*25+(1+sin(.028*x-1.2))*15+j*2+(x>249&&x<340?rand()*37:0);
      const y=219-h;ctx.fillStyle=p[j+5];ctx.fillRect(x,y,w,h);
      if(rand()>.45)ctx.fillRect(x+3,y-4,w*.54,5);
      if(rand()>.7)ctx.fillRect(x+5,y-15,.9,15);
      for(let a=x+2;a<x+w-2;a+=3)for(let b=y+5;b<215;b+=4){
       if(rand()>.44)continue;
       ctx.fillStyle=rand()>.25?'#ffe4a2b5':'#d5fcff75';ctx.fillRect(a,b,1.5,1.7);
       if(rand()>.91)lights.push([a,b]);
      }
      x+=w+rand()*4;
    }
   }
   const x=296;
   ctx.fillStyle=p[7];ctx.fillRect(x,91,1.3,104);
   poly(ctx,[[x,102],[x+8,201],[x-9,201]],p[7]);
   for(const [y,w] of [[130,12],[134,18],[139,15]]){
    ctx.fillStyle=p[7];ctx.fillRect(x-w/2,y,w,4);
    ctx.fillStyle='#ffe097';ctx.fillRect(x-w/2,y+2,w,1);
   }
   lights.push([x,91]);ctx.fillStyle=p[7];ctx.fillRect(0,211,400,9);
 }
 function prepare(key){
   phase=key;p=palette[key];seed=456+index*83;lights=[];
   stars=Array.from({length:175},()=>[rand()*400,rand()*184,rand()*.79+.15,rand()*6.28]);
   flakes=Array.from({length:122},()=>[rand()*490,rand()*270,rand()*1.22+.24,rand()*6.28]);
   clouds=layer(1140,500);
   for(let i=0;i<32;i++){
    const x=rand()*540,y=rand()*112+60;
    clouds.save();clouds.translate(x,y);clouds.scale(1,.09+rand()*.13);
    glow(clouds,0,0,48+rand()*80,'#fff5e37a');clouds.restore();
   }
   ground=layer();const g=ground;const lake=index===2||index===3;
   if(index===1){
    ridge(g,174,27,97,p[4]);
    peak(g,77,141,92,p[4],p[5]);
    peak(g,201,128,102,p[5],p[6]);
    peak(g,300,83,156,p[5],p[6]);
    ridge(g,219,16,305,p[6],5);
   }else if(index===3)city(g);
   else{
    ridge(g,175,17,64,p[4],0,lake?190:260);
    ridge(g,185,13,330,p[5],2,lake?192:260);
    if(!lake)ridge(g,209,20,30,p[6],8);
   }
   if(lake){
     const h=index===3?216:190;
     g.fillStyle=grad(g,h,260,[p[5],p[6],p[7]]);g.fillRect(0,h,400,260-h);
     for(let k=0;k<470;k++){
       g.fillStyle=rand()>.42?'#ffffff22':'#091c413d';g.fillRect(rand()*400,h+rand()*72,3+rand()*19,.4+rand()*.8);
     }
   }
   if(index===4){
     ridge(g,236,18,45,p[8]);
     for(let n=0;n<2;n++)for(let x=-6;x<410;x+=5+rand()*13){
       const y=238+15*n+10*sin(x*.015);
       fir(g,x,y,20+rand()*40+Math.pow(Math.abs(x-190)/205,2)*98,p[6+n],true);
     }
     ridge(g,262,9,5,p[8]);
   }else if(!lake){
    ridge(g,249,17,271,p[7],9);
    for(let x=0;x<410;x+=2+rand()*5)fir(g,x,267,6+Math.pow(Math.abs(x-191)/190,2)*(18+rand()*55),p[7],false);
   }else if(index===2){
     for(let x=0;x<406;x+=2+rand()*4)fir(g,x,270,Math.pow(Math.abs(x-199)/196,6)*100*rand()+4,p[7],false);
   }
 }
 function curtain(j){
    const ctx=layer(1152,500);
    const col=['67,235,175','56,201,255','163,102,255'][(index+j)%3];
    const wave=ctx.createLinearGradient(0,-126,0,10);
    for(const [stop,a] of [[0,0],[.4,.13],[.82,.55],[.94,.78],[1,0]])wave.addColorStop(stop,'rgba('+col+','+a+')');
    ctx.save();ctx.transform(1,0,.25,1,88,0);
    for(let x=-155;x<=488;x++){
     const y=110+22*j+sin(x*.017+j+index)*38+sin(x*.043+j)*13+sin(x*.14)*1.8;
     ctx.save();ctx.translate(x,y);ctx.scale(1,1+sin(x*.82)*.095+sin(x*.12)*.16);
     ctx.globalAlpha=.75+sin(x*.039)*.21;ctx.fillStyle=wave;ctx.fillRect(0,-126,1.17,136);ctx.restore();
    }
    ctx.restore();return ctx.canvas;
 }
 function aurora(t,opacity,ctx){
   curtains??=[0,1,2].map(curtain);
   ctx.save();ctx.globalCompositeOperation='screen';
   for(let j=0;j<3;j++){
    const shift=sin(t*.53+j*3.1)*66;
    ctx.globalAlpha=opacity*(.91+.09*cos(t*.87+j));
    ctx.drawImage(curtains[j],-88+shift,4*sin(t+j),576,250);
   }
   ctx.restore();
 }
 function draw(t,key,weather){
   if(phase!==key)prepare(key);
   const night=key==='night',dusk=key==='dusk',lake=index===2||index===3;
   c.fillStyle=grad(c,0,202,p.slice(0,3));c.fillRect(0,0,400,260);
   if(night||dusk)for(const [x,y,r,a] of stars){
     c.globalAlpha=(night?.67:.36)+.3*sin(t*1.87+a);
     dot(c,x,y,r,'white');
   }
   c.globalAlpha=1;
   const sx=night?(index===1||index===3?56:336):index===1?211:index===3?224:303,sy=night?98:index===3?116:index===1?110:126;
   const radius=night?16:25;
   if(night||index===0||index===5)aurora(t,night?(index===0?.95:.67):dusk?.44:.28,c);
   glow(c,sx,sy,night?54:106,p[3]+'a3');
   if(night){
    c.save();c.translate(sx,sy);c.rotate(-.62);c.fillStyle='#fffde9';
    c.beginPath();c.arc(0,0,radius,-Math.PI/2,Math.PI/2,true);
    c.bezierCurveTo(-9,10,-9,-10,0,-radius);c.fill();c.restore();
   }else dot(c,sx,sy,radius,p[3]);
   for(let j=0;j<2;j++){
    c.globalAlpha=night?.13:dusk?.26:.55;
    const x=((t*6+index*30)%570)-570*j;
    c.drawImage(clouds.canvas,x,0,570,250);
   }
   c.globalAlpha=1;c.drawImage(ground.canvas,0,0,400,260);
   if(lake){
     const h=index===2?190:216;
     c.save();c.translate(0,h*2);c.scale(1,-1);c.globalAlpha=.37;
     c.drawImage(view,0,2*(2*h-260),800,2*(260-h),0,2*h-260,400,260-h);c.restore();
     for(let i=0;i<130;i++){
       const x=i*137.21%400,y=h+(i*19.558%(260-h));
       c.fillStyle='#caf8ff42';c.fillRect(x+sin(t*1.36+i)*4,y,2+sin(t+i*.2)*5,.8);
       if(i<64){
        c.fillStyle=p[3]+'97';c.fillRect(sx+sin(t*1.25+i*42)*(.33*(y-h)+3),y,3+4*sin(i+t),1);
       }
     }
   }
   if(index===3){
    for(const [x,y] of lights){c.globalAlpha=.55+.45*sin(t*2+x);dot(c,x,y,1.3,y===91?'#ff8168':'#fff5c5')}
    c.globalAlpha=1;
    const x=(t*18)%442-20;glow(c,x,211,8,'#ffd479aa');c.fillStyle='#ffffd0';c.fillRect(x,210,6,1.6);
   }
   if(!night&&index!==4&&weather!=='rain'){
     for(let i=0;i<5;i++){
      const x=400-((t*15+i*11+75)%440),y=69+sin(i*2)*7+sin(t*.8)*4;
      const d=sin(t*5+i)*2;c.strokeStyle='#29324c';c.beginPath();c.moveTo(x-3.8,y-d);c.lineTo(x,y+1);c.lineTo(x+3.8,y-d);c.stroke();
     }
   }
   if(weather==='rain'){
     c.fillStyle='#1736564f';c.fillRect(0,0,400,260);c.lineWidth=.8;c.strokeStyle='#dffaff88';c.beginPath();
     for(const [x,y,r] of flakes){const X=(x+490-(t*55%490))%490-45,Y=(y+t*(115+r*88))%270-6;c.moveTo(X,Y);c.lineTo(X-2,Y+9)}
     c.stroke();
   }else if(weather==='snow'||(index===4&&weather==='default')){
    for(const [x,y,r,a] of flakes){
      const X=(x+sin(t+a)*7+t*5)%490-45,Y=(y+t*(10+14*r))%270-6;
      dot(c,X,Y,r,'#fffdf8c9');
    }
   }
 }
 return draw;
}
