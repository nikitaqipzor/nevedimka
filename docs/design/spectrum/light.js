// A luminous field is generated at the resolution of its use.
// The curve is shared across the data tile, the dial and the mood samples.
const spectrum=(()=>{
 const palettes=[
 ['#171431','#4c30ae','#d64285','#fc7240','#ffe6a6'],
 ['#111541','#3336cd','#6084ff','#86ddff','#d6fff4'],
 ['#141c34','#107c8a','#84e3b6','#f4e987','#fffcdf'],
 ['#35114d','#8627d8','#fa49a9','#ff9588','#fff6c3'],
 ['#391737','#c1372b','#ff8b22','#fff25b','#efffda']
 ].map(arr=>arr.map(s=>s.slice(1).match(/../g).map(c=>parseInt(c,16))));
 const cache=new Map();
 const clamp=x=>Math.max(0,Math.min(1,x));
 const smooth=t=>(t=clamp(t),t*t*(3-2*t));
 const bell=d=>Math.exp(-d*d);
 function draw(kind=0,size=420,shape='orb'){
  const key=[kind,size,shape].join('/');
  if(cache.has(key))return cache.get(key);
  const canvas=document.createElement('canvas');
  const w=canvas.width=size,h=canvas.height=shape==='light'?Math.round(size*.58):size;
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(w,h),data=im.data;
  let state=381;
  const palette=palettes[kind];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=i/w,v=j/h,x=u*2-1,y=v*2-1;
    const r=Math.hypot(x,y);
    let t,shine,alpha=1,second=0,border=0;
    if(shape==='orb'){
      if(r>1)continue;
      const z=Math.sqrt(1-r*r);
      const a=[-.66,.76,-.48,.65,-.92][kind];
      const X=x*Math.cos(a)-y*Math.sin(a),Y=x*Math.sin(a)+y*Math.cos(a);
      const fold=Y-.19*Math.sin(X*3.5+kind*1.4)-.42*z+.22;
      const side=smooth((fold+.055)/.15);
      t=.31+.6*(1-z)+.46*X+.08*Y;
      t=t*(1-side)+(.76-.54*X-.52*fold+.31*(1-z))*side;
      t+=.25*bell((X+.32)/.72)*bell((Y+.44)/.33)-.09;
      shine=.26*bell(fold/.04)+.13*bell((fold+.035)/.16)+.14*bell((r-.94)/.07);
      second=.58*bell((Y+.57)/.42)*bell((X-.55)/.54);
      border=smooth((r-.96)/.046);
      alpha=1-smooth((r-.949)/.051);
    }else{
      const line=v-(.88-.5*u+.24*Math.sin(4.6*u-1.1)+.27*Math.cos(3.5*v+2.2*u));
      const b2=v-(.96-.23*u-.37*Math.sin(4*u-2.1));
      t=.05+.22*v+.05*u+.31*bell(line/.43)+.42*bell(b2/.19)+.19*bell((u-.97)/.43);
      t+=.23*bell((u-.84)/.24)*bell((v-.45)/.34);
      t-=.38*bell((u-.1)/.68)*bell((v-.30)/.58);
      shine=.14*bell(b2/.075)+.18*bell((u-.9)/.05)*bell((v-.9)/.26);
      second=.62*bell((v-.07)/.49)*bell((u-.93)/.31);
    }
    state=state*16807%2147483647;
    let k=clamp(t)*3.999,lo=Math.floor(k),f=k-lo;
    const noise=((state%511)/510-.5)*(shape==='orb'?10:14);
    const idx=4*(j*w+i);
    for(let c=0;c<3;c++){
      const base=palette[lo][c]*(1-f)+palette[lo+1][c]*f;
      const col=base*(1-second)+palettes[(kind+1)%5][2][c]*second;
      data[idx+c]=col+shine*200+border*95+noise;
    }
    data[idx+3]=alpha*255;
  }
  ctx.putImageData(im,0,0);
  const url=canvas.toDataURL();cache.set(key,url);return url;
 }
 function orb(kind,size=360){
   return '<span aria-hidden="true" class="prism" style="--orb:url('+draw(kind,size)+')"><span></span></span>';
 }
 function paint(el,kind,width=560){
  el.style.setProperty('--field','url('+draw(kind,width,'light')+')');
 }
 return {orb,draw,paint};
})();
