function sky(el,index){
 const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
 canvas.className='lights';canvas.width=800;canvas.height=480;el.prepend(canvas);c.scale(2,2);
 let seed=137+index;const random=()=> (seed=seed*16807%2147483647)/2147483647;
 const g=c.createLinearGradient(0,0,0,240);
 ['#0a1026','#162646','#4f6398','#eb99a4'].forEach((color,i)=>g.addColorStop(i/3,color));
 c.fillStyle=g;c.fillRect(0,0,400,240);
 for(let i=0;i<320;i++){
  c.beginPath();c.arc(random()*400,random()*189,random()**3+.2,0,7);
  c.fillStyle='rgba(231,251,255,'+random()+')';c.fill();
 }
 c.globalCompositeOperation='screen';
 for(let j=0;j<3;j++){
  let noise=0;
  const color=['80,215,255','62,245,169','166,82,248'][(j+index)%3];
  for(let i=-102;i<950;i++){
   const x=i/2;
   noise=noise*.96+random()-.5;
   const y=96+26*j+Math.sin(x*.015+index+j*.6)*51+Math.sin(x*.042+j)*11+noise;
   const y0=y-96+noise*9;
   const grad=c.createLinearGradient(x-35,y0,x,y+12);
   for(const [stop,a] of [[0,0],[.65,.22],[.85,.63],[1,0]])grad.addColorStop(stop,'rgba('+color+','+a+')');
   c.strokeStyle=grad;c.lineWidth=.88;c.beginPath();c.moveTo(x-35,y0);c.lineTo(x,y+12);c.stroke();
  }
 }
 c.globalCompositeOperation='source-over';
 for(let n=0;n<3;n++){
   c.beginPath();c.moveTo(0,240);let d=0;
   for(let x=0;x<401;x++){
    d=.91*d+random()*3-1.5;
    const y=150+n*24+Math.sin(x*.022+n*2+index)*13+Math.sin(x*.067+n)*5+d+Math.min(x,400-x)*.18;
    c.lineTo(x,y);
   }
   c.lineTo(400,240);c.fillStyle=['#293555','#121e37','#090f20'][n];c.fill();
 }
 const f=c.createLinearGradient(0,0,0,240);
 f.addColorStop(0,'#080e1c33');f.addColorStop(.7,'#080e1c00');f.addColorStop(1,'#090f20');
 c.fillStyle=f;c.fillRect(0,0,400,240);
}
function printMark(index){
 const lines=Array.from({length:36},(_,i)=>'<path transform="rotate('+i*10+' 80 80)" stroke="currentColor" stroke-width="'+(i%3?2:5)+'" d="M80 3v'+(i%3?8:15)+'"/>').join('');
 const shapes=[
 lines+'<path d="M80 26V80L131 108" stroke="currentColor" stroke-width="11" fill="none"/><circle cx="80" cy="80" r="10" fill="#ed4c20"/>',
 '<path d="M16 148L54 7" stroke="currentColor" stroke-width="9"/><path d="M50 9H158L137 90H29Z" fill="currentColor"/>'+Array.from({length:6},(_,i)=>'<rect width="27" height="27" fill="#ffda21" transform="skewX(-14)" x="'+(52+i%2*54+(i>=2&&i<=3?27:0))+'" y="'+(9+27*Math.floor(i/2))+'"/>').join(''),
 '<path d="M18 28L146 10L136 129L10 153Z" fill="currentColor"/><path d="M30 45L128 32M27 76L120 64M25 107L95 98" stroke="#ffda21" stroke-width="10"/>',
 '<circle cx="80" cy="80" r="74" fill="currentColor"/><path d="M63 41L120 80L63 119Z" fill="#ffda21"/>',
 '<path d="M80 3V157M3 80H157M26 26L134 134M134 26L26 134" stroke="currentColor" stroke-width="27"/>',
 lines+'<path d="M45 83L70 108L122 51" stroke="currentColor" stroke-width="13" fill="none"/>'
 ];
 return '<svg class="mark" viewBox="0 0 160 160" aria-hidden="true">'+shapes[index]+'</svg>';
}
function cat(index){
 const black='#172436',paper='#fff8e5',red='#ff623f';
 const face='<path d="M42 45L47 10Q49 4 69 26Q84 21 99 27L121 9L123 51Q131 85 82 87Q35 85 42 45Z" fill="'+black+'"/>'+
 '<g fill="'+paper+'"><ellipse cx="63" cy="50" rx="10" ry="13"/><ellipse cx="93" cy="49" rx="10" ry="13"/></g>'+
 '<g fill="'+black+'"><ellipse cx="59" cy="51" rx="4" ry="7"/><ellipse cx="89" cy="50" rx="4" ry="7"/></g>'+
 '<path fill="'+red+'" d="M73 63l8-1-4 5Z"/><path d="M49 57L25 53M48 63L22 67M114 55L140 48M116 61L141 62" stroke="'+black+'" stroke-width="2.3"/>';
 const bits=[
 '<path d="M28 96q33 8 68-5l-8 34H33Z" fill="#ffb32a"/><path d="M33 101l-22-5q-7 20 21 18M41 90q-13-6 1-15" fill="none" stroke="'+red+'" stroke-width="5"/>',
 '<path d="M6 124L37 66L50 85L66 57L115 124Z" fill="#347bc1"/><path d="M38 64V24l-29 9 29 8" stroke="'+red+'" fill="'+red+'" stroke-width="3"/>',
 '<path d="M11 80L74 92L147 74L141 123L76 134L15 125Z" fill="'+red+'"/><path d="M74 94L76 131M22 92l40 7M89 100l45-10" stroke="'+paper+'" stroke-width="3"/>',
 '<rect x="24" y="78" width="106" height="55" rx="10" fill="#347bc1"/><circle cx="79" cy="104" r="25" fill="'+paper+'"/><circle cx="79" cy="104" r="18" fill="'+black+'"/><circle cx="75" cy="98" r="6" fill="white"/><rect x="104" y="85" width="16" height="9" fill="'+red+'"/>',
 '<path d="M30 84h112v45H30Z" fill="#ffb32a"/><path d="M32 90L13 72M140 90L157 68" stroke="'+red+'" stroke-width="9"/>',
 '<path d="M17 71L91 84L81 131L8 117Z" fill="'+red+'"/><path d="M20 81L50 106L86 88" stroke="white" stroke-width="3" fill="none"/>'
 ];
 return '<svg aria-hidden="true" class="cat" viewBox="0 0 174 144"><circle cx="87" cy="74" r="65" fill="#ffe085"/><g transform="rotate('+(index%2?7:-7)+' 80 70)"><path d="M47 124Q46 45 106 63Q130 68 131 123Q147 122 149 100Q145 73 158 83Q177 148 47 124" fill="'+black+'"/>'+face+bits[index]+'</g><path stroke="'+red+'" stroke-width="3" d="M16 19v21M6 30h20M149 13v14M142 20h14"/></svg>';
}
