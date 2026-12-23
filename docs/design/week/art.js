// Original artwork, generated once locally. No external rendering service.
const art = (() => {
  const PI = Math.PI, TAU = 2 * PI, cos = Math.cos, sin = Math.sin;
  function draw(width, height, paint) {
    const c = document.createElement('canvas');
    c.width = width * 2;
    c.height = height * 2;
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    paint(ctx);
    return c.toDataURL();
  }
  // Each pleat follows a different radius on a turned paper petal.
  const iris = draw(320, 320, ctx => {
    ctx.translate(160,160);
    const seed = [1,.93,1.05,.93,1,.93,1.08,1,.97,1.04,.96,1];
    for (let tier=0; tier<2; tier++) {
      const petals = tier ? 7 : 10;
      for (let p=0;p<petals;p++){
        ctx.save();
        ctx.rotate(TAU*p/petals + .15 + .24*tier);
        const len = (tier ? 92 : 143)*seed[p];
        const spread = 3.45/petals;
        const xy = (t,u) => {
          const angle=spread*t + .79*(1-u) + .045*sin(p*8+u*PI*2);
          const r=len*(.082+u*(.55+.345*Math.sqrt(Math.max(0,1-t*t))+.026*cos(t*7+p)+.023*sin(t*14+p*3)+.108*t));
          return [r*cos(angle),r*sin(angle)];
        };
        for (let i=0;i<206;i++){
          const t = 2*i/206-1, t1 = t+2.6/206;
          const light = .5+.36*cos((t+.12)*4.1)+.13*cos(t*10+p*.8)+.04*sin(t*38+p*3)+.04*cos(t*123);
          const shade = .5 + .5*cos(p*TAU/petals+1.97);
          const l = Math.max(0,Math.min(1,.88*light+.19*shade));
          const gradient = ctx.createLinearGradient(...xy(t,0),...xy(t,1));
          gradient.addColorStop(0,'#281163');
          gradient.addColorStop(.22,'hsl(253 86% '+(22+24*l)+'%)');
          gradient.addColorStop(.63,'hsl('+(244+l*9)+' 88% '+(35+43*l)+'%)');
          gradient.addColorStop(.92,'hsl('+(242+l*14)+' 96% '+(45+46*l)+'%)');
          gradient.addColorStop(1,'hsl(248 98% '+(53+39*l)+'%)');
          ctx.fillStyle=gradient;
          ctx.strokeStyle=gradient; ctx.lineWidth=.55;
          ctx.beginPath();
          for(let n=0;n<=18;n++)ctx.lineTo(...xy(t,n/18));
          for(let n=18;n>=0;n--)ctx.lineTo(...xy(t1,n/18));
          ctx.closePath();ctx.fill();ctx.stroke();
        }
        ctx.restore();
      }
    }
    const center = ctx.createRadialGradient(0,0,0,0,0,23);
    center.addColorStop(0,'#170944');center.addColorStop(.6,'#36198b');center.addColorStop(1,'#3913b000');
    ctx.fillStyle=center;
    ctx.fillRect(-24,-24,48,48);
    for (let j=0;j<120;j++){
      const r=1+Math.sqrt(j/120)*17, a=j*2.39996;
      ctx.beginPath();ctx.arc(cos(a)*r,sin(a)*r,.48+j/190,0,TAU);
      ctx.fillStyle='hsl(43 100% '+(57+18*cos(j*2)+j/7)+'%)';ctx.fill();
    }
  });
  // A still from a bundle of out-of-phase oscillations. A long exposure effect.
  const wave = draw(440, 150, ctx => {
    ctx.globalCompositeOperation='lighter';
    for(let i=0;i<96;i++) {
      const u=i/95;
      ctx.beginPath();
      for(let x=0;x<=440;x++){
        const s=x/440;
        const y=75 + (21+36*Math.pow(sin(s*4.5+.7),2))*
          (sin(s*11.8+u*3.25-.42)*.68 + cos(18*s-u*3.3)*.33 - .27*sin(s*24-1.1*u))
          + 26*(u-.5)*cos(s*12);
        ctx.lineTo(x,y);
      }
      const g=ctx.createLinearGradient(0,0,440,0);
      const shade = .16 + .68*Math.pow(sin(u*3.2+.3),4);
      g.addColorStop(0,'rgba(40,81,149,.21)');
      g.addColorStop(.19,'rgba(12,152,209,'+(.46*shade)+')');
      g.addColorStop(.49,'rgba(76,255,206,'+(.63*shade)+')');
      g.addColorStop(.72,'rgba(23,198,170,'+(.58*shade)+')');
      g.addColorStop(1,'rgba(36,109,191,.32)');
      ctx.strokeStyle=g;ctx.lineWidth=.68;ctx.stroke();
    }
  });
  return {iris,wave};
})();
