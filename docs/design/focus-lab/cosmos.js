// Original illustration. The atmosphere, orbital dust and paper grain share a reproducible noise field.
const artwork = (() => {
  let seed = 767864;
  const rng = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  const {sin,cos,exp,sqrt,PI,pow,abs,min,max,floor}=Math;
  const tau=2*PI;
  const field=Float32Array.from({length:65536},()=>rng());
  const mix=(a,b,x)=>a+x*(b-a);
  const smooth=x=>x*x*(3-2*x);
  function noise(x,y){
    const u=floor(x),v=floor(y);
    x=smooth(x-u); y=smooth(y-v);
    const a=(v&255)*256,b=((v+1)&255)*256;
    return mix(mix(field[a+(u&255)],field[a+((u+1)&255)],x),
      mix(field[b+(u&255)],field[b+((u+1)&255)],x),y);
  }
  const cloud=(x,y)=>noise(x,y)*.49+noise(x*2,y*2)*.28+noise(x*4,y*4)*.15+noise(x*9,y*9)*.08;
  function canvas(w,h,k,paint){
    const c=document.createElement('canvas');c.width=w*k;c.height=h*k;
    const g=c.getContext('2d');g.scale(k,k);paint(g,k);return c;
  }
  const paper=canvas(170,170,2,(g,k)=>{
    const pixels=g.createImageData(170*k,170*k);
    const data=pixels.data;
    for(let i=0;i<data.length;i+=4){
      data[i]=data[i+1]=data[i+2]=rng()>.4?25:255;data[i+3]=rng()*26;
    }
    g.putImageData(pixels,0,0);
  }).toDataURL();
  function haze(g,x,y,r,color){
    const glow=g.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,color);glow.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=glow;g.fillRect(x-r,y-r,r*2,r*2);
  }
  function world(g,x,y,r,moon=false){
    const k=2,diameter=2*k*r;
    const atlas=document.createElement('canvas');atlas.width=atlas.height=diameter;
    const plane=atlas.getContext('2d');
    const image=plane.createImageData(diameter,diameter), d=image.data;
    for(let j=0;j<diameter;j++)for(let i=0;i<diameter;i++){
      const a=i/(k*r)-1,b=j/(k*r)-1,q=a*a+b*b;
      if(q>=1)continue;
      const z=sqrt(1-q);
      const y0=b-.25*z, x0=Math.atan2(a,z);
      const swirls=cloud(x0*3,13*y0)*.038+cloud(x0*5,y0*34)*.027;
      const t=y0+swirls+.015*sin(4*x0+3*y0);
      const lines=cloud(x0*.8,t*73)*.56+cloud(x0*4,10*t)*.44;
      const bright=.4+.18*sin(9*t)+.14*sin(25*t)+.12*cos(31*t)+.06*sin(75*t)+.04*sin(216*t);
      const belt=moon?cloud(a*6,b*6):.65*bright+.66*lines;
      const lit=max(0,-.53*a-.78*b+.18*z);
      const light=pow(lit,.63);
      const edge=pow(1-z,2.75);
      const rim=edge*(.1+max(0,-.5*a-.87*b));
      const blue=exp(-abs(-.52*a-.76*b+.18*z+.16)*3);
      const grain=rng()*7-3;
      const offset=4*(i+j*diameter);
      const band=.55+.56*belt;
      d[offset]=(moon?13:20)+grain+blue*30+light*(moon?182:261)*band+rim*147+edge*34;
      d[offset+1]=14+grain+blue*23+light*(moon?192:76+147*belt)*band+rim*182+edge*23;
      d[offset+2]=(moon?39:48)+grain+blue*69+light*(moon?187:16+94*belt)*band+rim*195+edge*69;
      d[offset+3]=255;
    }
    plane.putImageData(image,0,0);
    g.drawImage(atlas,x-r,y-r,r*2,r*2);
  }
  const sky=canvas(380,480,2,(g,k)=>{
    const p=g.createImageData(380*k,480*k),d=p.data;
    for(let j=0;j<480*k;j++)for(let i=0;i<380*k;i++){
      const x=i/k,y=j/k,off=(j*380*k+i)*4;
      const f=cloud(x/65,y/61),v=cloud(x/43+f*3,y/120+f*4);
      const density=exp(-pow((y+.51*x-319)/107,2))*pow(.93*v+.58*f,2);
      const tail=pow(max(0,1-y/453),.9);
      const mixBlue=exp(-pow((x-275)/196,2)-pow((y-157)/133,2));
      const grain=rng()*4-2;
      d[off]=13+(grain+38*density+33*mixBlue+f*7)*tail;
      d[off+1]=15+(grain+26*density+29*mixBlue+f*8)*tail;
      d[off+2]=35+(grain+87*density+103*mixBlue+f*27)*tail;
      d[off+3]=255;
    }
    g.putImageData(p,0,0);
    for(let i=0;i<1720;i++){
      const x=rng()*380,y=rng()*424,s=.12+pow(rng(),5)*.84;
      g.globalAlpha=(.22+.78*rng())*min(1,(430-y)/115);
      g.fillStyle=i%5===0?'#ffdeb8':'#e0edff';
      g.beginPath();g.arc(x,y,s,0,tau);g.fill();
      if(s>.8)haze(g,x,y,s*4,'#c8c1ff66');
    }
    g.globalAlpha=1;
    const star=(x,y,r)=>{
      haze(g,x,y,16,'#9fb9ff8c');g.save();g.translate(x,y);
      g.fillStyle='#fff4de';g.beginPath();
      g.moveTo(0,-r);g.quadraticCurveTo(.4,-.4,r*.72,0);g.quadraticCurveTo(.4,.45,0,r);
      g.quadraticCurveTo(-.4,.45,-r*.72,0);g.quadraticCurveTo(-.4,-.45,0,-r);g.fill();g.restore();
    };
    star(48,132,9);star(331,304,7);star(269,68,4);star(119,351,5);star(88,85,3);
    const cx=190,cy=218;
    haze(g,cx-12,cy-32,189,'#998bf585');
    haze(g,cx-25,cy-47,161,'#ff9c526e');
    g.save();g.translate(cx,cy);g.rotate(-.365);
    const ring = back=>{
      for(let j=0;j<226;j++){
        const r=114+j*.287;
        const a=.14+.18*noise(j*.14,31)+.27*noise(j*.05,23);
        const f=j<11||j>205?.1:j<69?.52:j<73?.05:j<135?.87:j<147?.032:j<186?.65:j<191?.02:.33;
        g.globalAlpha=a*f*(back?.56:1);
        g.lineWidth=.47;g.strokeStyle=j>147?'#fff0db':j<72?'#bbabf9':'#ffd496';
        g.beginPath();g.ellipse(0,0,r,r*.208,0,back?PI:0,back?tau:PI);g.stroke();
      }
      g.globalAlpha=1;
      for(let i=0;i<9400;i++){
        const theta=PI*(rng()+(back?1:0)),w=105+86*rng();
        const x=w*cos(theta), y=w*.208*sin(theta)+rng()-.5;
        g.fillStyle=i%3===0?'#fff2df88':'#cfbdff55';
        const s=.12+pow(rng(),4)*.88;g.fillRect(x,y,s,s*.7);
      }
    };
    ring(true);
    world(g,0,0,97);
    ring(false);
    g.restore();
    world(g,296,112,15,true);world(g,72,304,8,true);
  }).toDataURL('image/jpeg',.97);
  return {sky,paper};
})();
