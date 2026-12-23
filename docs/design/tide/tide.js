(()=>{
 const q=s=>document.querySelector(s),all=s=>document.querySelectorAll(s);
 const main=q('main'),morning=q('.morning'),focus=q('.focus'),bay=q('.bay'),film=q('video');
 const less=matchMedia('(prefers-reduced-motion:reduce)');
 all('canvas,.stamp i,.brand i,.mount svg').forEach(el=>el.remove());
 q('.brand').insertAdjacentHTML('afterbegin','<svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.9"><path d="M6 15a10 10 0 0 1 20 0M2 18q5 -3 14 0t14 0M5 22q4 -2 11 0t11 0M10 26q2 -1 6 0t6 0"/></svg>');
 const panel=document.createElement('div');panel.className='player';
 const todo=q('.morning .body'),list=$('list');
 panel.append(todo.firstElementChild,$('task'),$('start'));
 todo.prepend(panel);
 const drawer=document.createElement('div');drawer.className='drawer';
 drawer.append(q('.below'),list,q('.shortcuts'),$('skip'));todo.append(drawer);
 const count=document.createElement('span');count.id='pending';q('.below h3').append(count);
 q('.shortcuts').append($('skip'));
 const handle=document.createElement('button');handle.id='handle';handle.setAttribute('aria-label','Смахнуть вверх для фокуса');
 handle.innerHTML='<span></span>';todo.prepend(handle);
 const newCount=()=>{count.textContent=more.length?'  '+more.filter(t=>t.done).length+' / '+more.length:''};
 new MutationObserver(newCount).observe(list,{childList:true});newCount();
 const name=$('working');
 focus.prepend($('time'));focus.prepend(q('.bar'));
 $('time').after(name);
 const custom=document.createElement('button');custom.id='soundless';custom.setAttribute('aria-label','Остановить движение');
 q('header').append(custom);
 let still=less.matches;
 function play(){
   custom.innerHTML=icon(still?'Play':'Pause');
   custom.setAttribute('aria-label',still?'Включить движение':'Остановить движение');
   document.body.classList.toggle('still',still);
   if(still||document.hidden||main.hidden||q('.evening').classList.contains('active'))film.pause();
   else film.play().catch(()=>{});
 }
 custom.onclick=()=>{still=!still;play()};
 less.onchange=e=>{still=e.matches;play()};
 document.addEventListener('visibilitychange',play);
 new MutationObserver(play).observe(main,{attributes:true,attributeFilter:['hidden']});
 new MutationObserver(play).observe(q('.evening'),{attributes:true,attributeFilter:['class']});
 play();
 // The three gulls follow different flight paths. Their wings fold independently.
 for(let n=0;n<3;n++){
  const gull=document.createElement('div');gull.className='bird';
  gull.innerHTML='<svg viewBox="0 0 40 15"><path d="M0 1Q11 0 20 10Q28 0 40 1Q28 4 20 14Q9 4 0 1" fill="#172b35"/></svg>';
  q('.flock').append(gull);
 }
 const reduced=()=>less.matches||still;
 let anim;
 function transition(from,to){
   if(reduced())return;
   const scale=Math.min(1.8,from.width/to.width);
   const y=from.top-to.top,x=from.left-to.left;
   anim=name.animate([{transform:'translate('+x+'px,'+y+'px) scale('+scale+')',opacity:.65},{transform:'none',opacity:1}],{duration:620,easing:'cubic-bezier(.17,.88,.18,1)'});
 }
 function enter(){
   const from=$('task').getBoundingClientRect();
   start();window.scrollTo(0,0);
   transition(from,name.getBoundingClientRect());
 }
 $('start').onclick=handle.onclick=enter;
 $('back').onclick=()=>{
   const from=name.getBoundingClientRect();anim?.cancel();go(0);
   const to=$('task').getBoundingClientRect();
   if(!reduced())$('task').animate([{transform:'translateY('+(from.top-to.top)+'px)',opacity:.55},{transform:'none',opacity:1}],{duration:500,easing:'cubic-bezier(.2,.8,.25,1)'});
 };
 // Only the dedicated grip and scenery intercept vertical gestures. Lists remain scrollable.
 let tracking=null;
 function gesture(el,dir,commit){
   el.addEventListener('pointerdown',e=>{
     if(e.button!==0||tracking||e.target.closest('button')&&el!==handle)return;
     tracking={y:e.clientY,id:e.pointerId};el.setPointerCapture(e.pointerId);
   });
   el.addEventListener('pointermove',e=>{
     if(tracking?.id!==e.pointerId)return;
     const distance=Math.max(0,(e.clientY-tracking.y)*dir);
     if(distance>5&&!reduced()){
       document.body.classList.add('drag');
       const f=Math.min(1,distance/145);
       main.style.setProperty('--dy',Math.round(dir*f*93)+'px');
       bay.style.setProperty('--zoom',String(1+f*.07));
       main.style.setProperty('--fade',String(1-f*.84));
     }
   });
   const finish=e=>{
     if(tracking?.id!==e.pointerId)return;
     const pass=e.type==='pointerup'&&(e.clientY-tracking.y)*dir>=60;
     tracking=null;
     document.body.classList.remove('drag');
     if(pass)commit();
     main.removeAttribute('style');bay.removeAttribute('style');
   };
   el.addEventListener('pointerup',finish);el.addEventListener('pointercancel',finish);
 }
 gesture(handle,-1,enter);gesture(q('.morning .cover'),-1,enter);
 gesture(focus,1,()=>$('back').click());
 // Keep a separate, visible way to reach the end-of-day review.
 $('skip').innerHTML=icon('Sunset')+'Итог дня';
 q('.shortcuts button:nth-child(2)').innerHTML=icon('NotebookPen')+'Запись';
 q('#coach').setAttribute('aria-label','Наставник');
 const note=document.createElement('div');note.className='calm';note.textContent='Проведите вниз, чтобы свернуть';
 q('.controls').after(note);
 $('stop').onclick=()=>{pause();go(2);window.scrollTo(0,0)};
 $('next').addEventListener('click',()=>window.scrollTo(0,0));
})();
