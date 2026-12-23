(()=>{
 const q=s=>document.querySelector(s),all=s=>document.querySelectorAll(s);
 const put=(el,html)=>el.insertAdjacentHTML('beforeend',html);
 const before=(el,html)=>el.insertAdjacentHTML('beforebegin',html);
 const make=(tag,cls,content='')=>Object.assign(document.createElement(tag),{className:cls,innerHTML:content});
 const arrow=icon('ArrowUpRight');
 const mark='<svg viewBox="0 0 32 32" width="29" height="29" fill="none" stroke="currentColor" stroke-width="1.45" aria-hidden="true">'+
 Array.from({length:7},(_,i)=>'<ellipse cx="16" cy="16" rx="6.6" ry="14" transform="rotate('+i*180/7+' 16 16)"/>').join('')+'</svg>';
 all('canvas,.mount>svg,.stamp i,.brand i,.dot').forEach(el=>el.remove());
 q('.brand').insertAdjacentHTML('afterbegin',mark);
 $('coach').innerHTML=icon('Sparkle')+'Наставник';
 const hero=make('div','hero lit'),body=q('.morning .body');
 body.prepend(hero);
 hero.append(q('.morning .body>.line'),$('task'),$('start'));
 spectrum.paint(hero,0,740);
 const cover=q('.morning .cover');
 cover.prepend(cover.querySelector('h1'));
 const rail=make('div','cards');
 const work=make('button','metric work','<span class="legend">Фокус за 7 дней'+arrow+'</span><span class="value" id="total"></span><span id="miniChart"></span>');
 const journey=make('button','metric journey','<span class="legend">Мой путь'+arrow+'</span><span class="dial" id="smallDial"></span>');
 rail.append(work,journey);hero.after(rail);
 const jump=id=>q('[data-place='+id+']').click();
 journey.onclick=()=>jump('path');
 work.onclick=()=>q('#more [data-help=stats]').click();
 const plan=q('.below');plan.querySelector('h3').textContent='План дня';
 const count=make('small','count');plan.querySelector('h3').after(count);
 function updatePlan(){
   count.textContent=more.length?more.filter(m=>m.done).length+' из '+more.length:'';
 }
 new MutationObserver(updatePlan).observe($('list'),{childList:true});updatePlan();
 q('.shortcuts').append($('skip'));$('skip').innerHTML=icon('Sunset')+'Итог дня';
 const weekly=[25,40,30,60,15,55,50],labels=['Ср','Чт','Пт','Сб','Вс','Пн','Вт'];
 const tracker=make('div','pathTracker','<div class="dial" id="bigDial"></div><div class="range" id="leftDays"></div>');
 q('.mount').append(tracker);
 q('.mount .stamp').remove();q('#path .tag').textContent='Цель на 90 дней';
 const summary=mins=>Math.floor(mins/60)+'<small>ч</small> '+String(mins%60).padStart(2,'0')+'<small>м</small>';
 function dial(el,big){
  const n=Math.min(day+24,90);
  let ticks='';
  for(let i=0;i<90;i++){
   const color=i<n?'hsl('+(31-i*2.85)+' 100% '+(74-i*.15)+'%)':'#ffffff32';
   ticks+='<path d="M 100 8 V '+(i%5?22:27)+'" stroke="'+color+'" stroke-width="2.35" stroke-linecap="round" transform="rotate('+i*4+' 100 100)" style="--i:'+i+'"/>';
  }
  el.innerHTML='<svg viewBox="0 0 200 200" aria-hidden="true">'+ticks+'</svg><span>'+n+'<small> / 90</small>'+(big?'<em>Пройдено '+Math.round(100*n/90)+'%</em>':'')+'</span>';
  el.setAttribute('aria-label','День '+n+' из 90');
  const rem=90-n;
  const unit=new Intl.PluralRules('ru').select(rem);
  $('leftDays').textContent=rem?'До цели '+rem+' '+(unit==='one'?'день':unit==='few'?'дня':'дней'):'Путь завершён';
 }
 function chart(el,detail){
  const peak=Math.max(60,...weekly);
  el.innerHTML=weekly.map((m,i)=>{
   const tag=detail?'button':'span';
   return '<'+tag+' class="barItem" aria-label="'+labels[i]+', '+m+' мин" style="--i:'+i+';--h:'+Math.max(4,100*m/peak)+'%"><i></i><b>'+labels[i]+'</b></'+tag+'>';
  }).join('');
  if(detail){
    for(const [i,b] of Array.from(el.children).entries())b.onclick=()=>{
     for(const el of b.parentNode.children)el.setAttribute('aria-pressed',el===b);
     $('readout').textContent=labels[i]+' · '+weekly[i]+' мин в фокусе';
    };
    el.lastChild.click();
  }
 }
 const sum=()=>weekly.reduce((a,b)=>a+b,0);
 function refreshMetrics(){
   $('total').innerHTML=summary(sum());chart($('miniChart'));
   dial($('smallDial'),false);dial($('bigDial'),true);
 }
 window.showStats=info=>{
   info.querySelector('p').remove();
   put(info,'<div class="value">'+summary(sum())+'</div><p>За последние 7 дней</p><div id="detail"></div><p id="readout" aria-live="polite"></p>');
   chart($('detail'),true);
 };
 refreshMetrics();
 const logged=new WeakMap();
 $('report').addEventListener('submit',()=>{
   if(!task.saved)return;
   const minutes=Math.floor(task.ms/60000),was=logged.get(task)||0;
   weekly[6]+=minutes-was;logged.set(task,minutes);refreshMetrics();
 });
 $('next').addEventListener('click',()=>{
  weekly.shift();weekly.push(0);labels.push(labels.shift());refreshMetrics();
  moodIndex=1;updateMood();$('saveMood').textContent='Сохранить';
 });
 const orb=make('div','halo',spectrum.orb(0,650));
 before($('working'),'<div class="caption">Главное дело</div>');
 q('.focus .bar').after(orb);orb.append($('time'));
 const pauseState=()=>q('.focus').classList.toggle('paused',task.since===null);
 new MutationObserver(pauseState).observe($('pause'),{childList:true});pauseState();
 $('stop').onclick=()=>{pause();go(2);window.scrollTo(0,0)};
 const report=q('.evening .cover');report.prepend(report.querySelector('h1'));
 const moods=['Собранно','Спокойно','Легко','Радостно','Энергично'];
 let moodIndex=1;
 const journal=q('#journal .pad'),note=make('div','mood');
 note.innerHTML='<div class="moodText"><span>Как вы сейчас?</span><strong id="emotion" aria-live="polite"></strong><button id="saveMood">Сохранить</button></div><div id="moodLight"></div><div id="choices"></div>';
 journal.querySelector('h1').after(note);
 function updateMood(){
   $('emotion').textContent=moods[moodIndex];
   $('moodLight').innerHTML=spectrum.orb(moodIndex);
   for(const [i,button] of Array.from($('choices').children).entries())button.setAttribute('aria-pressed',i===moodIndex);
 }
 moods.forEach((name,i)=>{
   const b=make('button','',spectrum.orb(i,84));
   b.setAttribute('aria-label',name);
   b.onclick=()=>{moodIndex=i;updateMood();$('saveMood').textContent='Сохранить'};
   $('choices').append(b);
 });
 const notes=new Map();
 $('saveMood').onclick=()=>{
   notes.get(day)?.remove();
   const item=window.entryForToday('Настроение','Сегодня мне '+moods[moodIndex].toLowerCase()+'.');
   item.classList.add('moodEntry');item.prepend(make('div','swatch',spectrum.orb(moodIndex,84)));
   notes.set(day,item);$('saveMood').textContent='Сохранено ✓';
 };
 updateMood();
 const settings=q('#more [data-help=settings]');
 settings.addEventListener('click',()=>{
   const group=make('div','typeChoice','<h3>Шрифт заголовков</h3>');
   for(const family of ['Manrope','Golos Text','Onest']){
    const option=make('button','',family);
    option.style.fontFamily=family;
    option.setAttribute('aria-pressed',family===(document.body.dataset.type||'Manrope'));
    option.onclick=()=>{
     document.body.dataset.type=family;
     group.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b===option));
    };
    group.append(option);
   }
   $('info').append(group);
 });
 q('#journal .stamp').remove();q('#more .stamp').remove();q('#studio .stamp').remove();
 const morePanel=q('#more .pad');
 const stats=q('#more [data-help=stats]');
 const quick=make('button','insights lit','<span>Аналитика '+arrow+'</span><strong>Ритм недели</strong>'+icon('ChartSpline'));
 quick.onclick=()=>stats.click();spectrum.paint(quick,1,520);
 morePanel.querySelector('h1').after(quick);
 stats.hidden=true;
 q('#studio h1').insertAdjacentHTML('afterend','<span id="draft">Черновик</span>');
 const length=make('small','length');
 q('#studio label').prepend(length);
 const chars=()=>{length.textContent=$('copy').value.length+' / 700'};
 $('copy').oninput=chars;chars();
 new MutationObserver(chars).observe($('studio'),{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(!btn||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  if(btn.matches('.row button:first-child'))q('.count').animate([{opacity:.1,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:230});
 });
})();
