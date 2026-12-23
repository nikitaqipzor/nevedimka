// A valley at three different times of day. All coordinates are local to the illustration.
document.querySelectorAll('canvas').forEach((el,k)=>{
 const day=k===1,night=k===2,w=380,h=day?730:240;
 el.width=w*2;el.height=h*2;
 const c=el.getContext('2d');
 c.scale(2,2);
 let seed=19;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 function wash(y,y2,colors){
   const g=c.createLinearGradient(0,y,0,y2);
   colors.forEach((x,i)=>g.addColorStop(i/(colors.length-1),x));
   c.fillStyle=g;c.fillRect(0,y,w,y2-y);
 }
 function circ(x,y,r,col){
   c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
 }
 function poly(p,col){
   c.fillStyle=col;c.beginPath();p.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.fill();
 }
 function pine(x,y,l,col){
   const p=[[x,y-l]],a=.085+rand()*.09;
   c.fillStyle=col;c.fillRect(x-l*.014,y-l,l*.028,l);
   for(let side of [-1,1])for(let i=0;i<=18;i++){
    const t=side===-1?i/18:1-i/18;
    p.push([x+side*l*t*a*(.48+rand()*.7),y-l+t*l*.91]);
   }
   poly(p,col);
 }
 function hill(base,amp,offset,color,trees=0,until=h){
   const p=[[0,until]],edge=[];
   let t=0;
   for(let x=0;x<=w;x++){
    t=t*.88+rand()-.5;
    const b=x+offset;
    const y=base+amp*(Math.sin(b*.014)+Math.cos(b*.035)*.31+Math.cos(b*.067)*.095)+t;
    edge.push(y);p.push([x,y]);
   }
   p.push([w,until]);poly(p,color);
   if(trees)for(let x=0;x<w;x+=1+rand()*4) pine(x,edge[Math.floor(x)]+3,5+trees*rand(),color);
 }
 function birds(x,y,col){
   c.strokeStyle=col;c.lineWidth=1.45;
   for(let [dx,dy,r] of [[0,0,7],[23,-12,5],[-14,-18,4]]){
    c.beginPath();c.moveTo(x+dx-r,y+dy-r/2);c.quadraticCurveTo(x+dx-2,y+dy-r/2,x+dx,y+dy);
    c.quadraticCurveTo(x+dx+2,y+dy-r/2,x+dx+r,y+dy-r/2);c.stroke();
   }
 }
 if(!day){
  wash(0,h,night?['#2d3153','#695477','#d48380','#ffad72','#ffdf9e']:['#ffeccc','#ffdfa7','#ffb769','#ffdd94']);
  if(night){
   for(let i=0;i<85;i++)circ(rand()*w,rand()*127,rand()*.9,'#fffbdebf');
   c.save();c.translate(302,70);c.rotate(-.51);
   c.beginPath();c.arc(0,0,24,-Math.PI/2,Math.PI/2,true);
   c.bezierCurveTo(-17,15,-17,-15,0,-24);c.fillStyle='#fff4c7';c.fill();c.restore();
  }else{
   circ(293,111,60,'#fff9d443');circ(293,111,46,'#fff6c961');circ(293,111,36,'#fff9ce');
   birds(231,95,'#765429');
  }
  hill(156,25,195,night?'#a1606b':'#dd9357');
  hill(169,31,332,night?'#795673':'#a57843');
  hill(186,22,209,night?'#594968':'#737343',5);
  hill(212,32,395,night?'#413454':'#3e5e46',15);
  hill(236,23,228,night?'#282839':'#1d433a',21);
  for(let [x,y,l] of [[4,260,110],[22,250,78],[62,263,68],[325,252,55],[361,258,97],[340,265,64],[378,265,93]])pine(x,y,l,night?'#232338':'#163932');
 }else{
  wash(0,460,['#aed2cf','#d5e6d9','#f3f1d5','#ffe0a5']);
  circ(279,367,53,'#fffad74f');circ(279,367,38,'#fffce0');
  birds(48,362,'#36585c');
  hill(413,44,270,'#8aaf9f');
  hill(438,45,396,'#518985',7);
  hill(469,38,188,'#337070',10);
  wash(466,h,['#b3d1b0','#65a49c','#2a706d','#103d3e','#0c3132']);
  for(let n=0;n<560;n++){
   const x=rand()*380,y=rand()*191+466;
   c.fillStyle=Math.abs(x-278)<(y-450)*rand()*.64?'#fff4b4a9':rand()>.46?'#fff9b842':'#002c341f';
   c.fillRect(x,y,rand()*24,rand()*1.4);
  }
  for(let i=0;i<2;i++){
   const col=i?'#194b4c':'#245c5b';
   c.save();if(i){c.translate(380,23);c.scale(-1,1)}
   poly([[0,406],[58,455],[147,479],[138,482],[0,489]],col);
   for(let x=0;x<138;x+=2)pine(x,480,5+(138-x)*(rand()*.52+.11),col);
   c.restore();
  }
  const x=211,y=522;
  poly([[x-15,y],[x+16,y],[x+10,y+5],[x-10,y+5]],'#143837');
  poly([[x,y-44],[x,y-3],[x-16,y-3]],'#fff7cb');
  poly([[x+2,y-35],[x+2,y-3],[x+14,y-3]],'#e7884e');
  for(let i=0;i<24;i++){
   c.fillStyle='#f8c18368';c.fillRect(x+rand()*18-14,y+9+rand()*25,rand()*12,1);
  }
  for(let x=0;x<380;x+=3)pine(x,766,40+Math.pow(Math.abs(x-190)/190,3)*(rand()*115+117),'#0d3232');
  wash(540,730,['#10323300','#0c3232c9','#0c3031']);
 }
 const img=c.getImageData(0,0,w*2,h*2),d=img.data;
 for(let i=0;i<d.length;i+=4){
   const v=(rand()+rand()-1)*17;
   d[i]+=v;d[i+1]+=v;d[i+2]+=v;
 }
 c.putImageData(img,0,0);
});
