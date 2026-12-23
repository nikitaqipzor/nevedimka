(() => {
 const mode=document.body.dataset.mode;
 const live=mode==='live',light=mode==='light';
 const one=s=>document.querySelector(s);
 let clock=0,active=null,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
 let phase=live?'dusk':light?'dawn':'night',weather=live?'snow':'default';
 const times={dusk:'Вечер',night:'Ночь',dawn:'Утро',day:'День',auto:'По часам'};
 const skies={snow:'Снег',rain:'Дождь',clear:'Ясно'};
 function now(){
   const hour=new Date().getHours();
   return phase!=='auto'?phase:hour<6||hour>=22?'night':hour<11?'dawn':hour<17?'day':'dusk';
 }
 function sync(){
   document.body.dataset.time=now();
   if(live)for(const el of document.querySelectorAll('.weather')){
    el.firstElementChild.textContent=times[phase];el.lastElementChild.textContent=skies[weather];
   }
   draw();
 }
 function select(key){
   const options=key==='time'?times:skies;
   const info=one('#info');
   info.innerHTML='<div class="line"><h3>'+(key==='time'?'Время суток':'Погода')+'</h3><button aria-label="Закрыть">'+icon('X')+'</button></div><p>'+(key==='time'?'«По часам» берёт местное время устройства.':'Демонстрация погоды без геолокации.')+'</p>';
   info.querySelector('button').onclick=()=>info.close();
   for(const [id,name] of Object.entries(options)){
    const b=document.createElement('button');b.className='link';b.textContent=name;
    if(id===(key==='time'?phase:weather))b.insertAdjacentHTML('beforeend',icon('Check'));
    b.onclick=()=>{
      if(key==='time')phase=id;else weather=id;
      sync();info.close();
    };info.append(b);
   }
   info.showModal();
 }
 if(live)for(const el of document.querySelectorAll('.hero')){
   const control=document.createElement('div');control.className='weather';
   for(const key of ['time','weather']){
    const b=document.createElement('button');
    b.setAttribute('aria-label',key==='time'?'Изменить время суток':'Сменить погоду');
    b.onclick=()=>select(key);control.append(b);
   }
   el.append(control);
 }
 if(light){
   const b=one('.morning .body');one('#skip').after(one('.shortcuts'));
   one('.lead').prepend(one('.lead .line'));
   one('.entry h3').after(one('.entry img'));
   one('#studio .frame').after(one('.networks'));
 }else if(live){
   one('.lead').prepend(one('.lead .line'));
   one('.lead').after(one('.below'));one('.below').after(one('#list'));
   const grid=document.createElement('div');grid.className='live-grid';one('#studio .pad').prepend(grid);
   grid.append(one('#studio .frame'),one('.networks'));
 }
 function draw(){
   if(!active)return;
   active.draw(clock,now(),weather);
 }
 const dock=one('#dock');
 function update(){
   const next=northScenes.find(({el})=>{
     const section=el.closest('section');
     return section?section.classList.contains('active')&&!one('main').hidden:!el.closest('article').hidden;
   });
   if(!next||active===next)return;
   active=next;draw();
   if(!playing)return;
   const box=active.el.closest('article,section');
   const card=box.querySelector('.pad,.body,.controls');
   card?.animate([{opacity:.12,transform:'translateY(13px)'},{opacity:1,transform:'none'}],{duration:370,easing:'cubic-bezier(.2,.72,.25,1)'});
   active.view.animate([{opacity:.5},{opacity:1}],{duration:540,easing:'ease-out'});
   dock.querySelector('[aria-current=page] svg')?.animate([{transform:'scale(.8)'},{transform:'scale(1.12)'},{transform:'scale(1)'}],{duration:320});
 }
 const ob=new MutationObserver(update);
 for(const el of document.querySelectorAll('article,section,main'))ob.observe(el,{attributes:true,attributeFilter:['class','hidden']});
 let nextFrame=0,last=0,visible=true;
 function frame(stamp){
   nextFrame=0;
   if(!visible||!playing||document.hidden)return;
   if(stamp-last>=1000/30-1){
     if(last)clock+=Math.min(.12,(stamp-last)/1000);
     last=stamp;draw();
   }
   nextFrame=requestAnimationFrame(frame);
 }
 function schedule(){
   cancelAnimationFrame(nextFrame);last=0;
   if(playing&&visible&&!document.hidden)nextFrame=requestAnimationFrame(frame);
 }
 window.setMotion=allow=>{
   playing=allow;
   if(!playing)for(const a of document.getAnimations())a.finish();
   document.body.classList.toggle('still',!playing);
   schedule();
 };
 new IntersectionObserver(rows=>{visible=rows[0].isIntersecting;schedule()}).observe(document.documentElement);
 document.addEventListener('visibilitychange',schedule);
 if(live)setInterval(()=>{if(phase==='auto'&&document.body.dataset.time!==now())sync()},30000);
 update();sync();window.setMotion(playing);
})();
