(() => {
'use strict';
const $ = (s, el=document)=>el.querySelector(s);
const all = (s,el=document)=>[...el.querySelectorAll(s)];
const safe = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon = (name,size=20,fill=false)=>`<svg height="${size}" width="${size}" viewBox="0 0 24 24" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbols[name]}</svg>`;
function b(key,body,css='',aria='',pressed){
 return `<button type="button" data-do="${key}" class="${css}"${aria?' aria-label="'+safe(aria)+'"':''}${pressed!=null?' aria-pressed="'+pressed+'"':''}>${body}</button>`;
}
const concepts=[
  ['orbit','04','Орбита','Одно дело на экране'],
  ['paper','05','Блокнот','План от руки'],
  ['dial','06','Пульт','Таймер с регулятором']
];
const pages=[['focus','Фокус','Focus'],['plan','План дня','ListChecks'],['journal','Дневник','BookOpen']];
const modal=$('dialog');
const small=matchMedia('(max-width: 1040px)');
const first=concepts.find(([k])=>location.hash==='#'+k)?.[0];
let single=first || '', last=first || 'orbit', page='focus', timeout;
const seed=()=>({
  tasks:['Разобрать почту','Составить план на неделю','Заказать продукты','Погулять в парке'],
  completed:[true,false,false,false], current:1,
  history:[{heading:'Разобрать почту',text:'Ответил на три письма. Встречу перенесли на четверг.'}],
  minutes:25, seconds:1500, until:0, paused:[]
});
let s=seed();
const done=()=>s.completed.filter(Boolean).length;
const complete=()=>s.current<0;
const title=()=>complete()?'Всё на сегодня':s.tasks[s.current];
const label=()=>s.until?'Пауза':s.seconds===s.minutes*60?'Начать':'Продолжить';
const padded=n=>String(n).padStart(2,'0');
const clock=()=>padded(Math.floor(s.seconds/60))+':'+padded(s.seconds%60);
const slide=dir=>b('skip:'+dir,icon(dir===1?'ChevronRight':'ChevronLeft',22),'round arrow',dir===1?'Следующая задача':'Предыдущая задача');
const progress=()=>`${done()} из ${s.tasks.length}`;
const playLabel=()=>s.until?'Пауза':s.seconds===s.minutes*60?'Начать фокус':'Продолжить';
const playIcon=()=>icon(s.until?'Pause':'Play',17,true);
function titleButton(){
  const l=[...title()].length;
  return b('edit',safe(title()).replace(/ (на|в|за|из|от|к|с|по|и) /gi,(_,w)=>' '+w+'&nbsp;'),'focus-name '+(l<=26?'short':l<43?'medium':'long'),'Изменить задачу. '+title());
}
function tabs(id){
  return `<nav class="dock" aria-label="Разделы">${pages.map(([key,name,symbol])=>
      b('page:'+key,(id==='paper'?'':icon(symbol,20))+`<span>${name}</span>`,'','',page===key)
  ).join('')}</nav>`;
}
function orbitHead(){
  return `<div class="head">
   <div class="nameplate">${icon('Orbit',25)}Невидимка</div>
   ${b('page:plan','День 24 '+icon('ChevronRight',15),'day-num')}
  </div>`;
}
function orbit(){
  const picker = complete()?b('edit',icon('Plus',18)+' Новая задача','orbit-start'):`
   <div class="orb-buttons">
    ${b('duration',icon('Timer',21),'round','Выбрать длительность')}
    ${b('start',playIcon()+playLabel(),'orbit-start')}
    ${b('finish',icon('Check',24),'round','Завершить задачу')}
   </div>`;
  const orbitText = s.until?'В фокусе':s.seconds<s.minutes*60?'Пауза':'Текущая задача';
  return `${orbitHead()}
   <div class="orbit-body">
    <div class="flight">${b('edit',`<i></i>${complete()?'План выполнен':orbitText} ${icon('PenLine',14)}`,'flight-name','Изменить задачу')}</div>
    <div class="orb-title">${complete()?'':slide(-1)}${titleButton()}${complete()?'':slide(1)}</div>
    ${complete()?'':b('duration',`<span class="chrono">${clock()}</span>`,'clock-link','Настроить таймер')}
    ${picker}
    ${b('page:plan',`<span class="tiny-progress">${s.completed.map((t,i)=>`<i class="${t?'done':i===s.current?'active':''}"></i>`).join('')}</span>Выполнено ${progress()}`,'orb-count')}
   </div>`;
}
const squiggle=`<svg class="underline" viewBox="0 0 154 14" aria-hidden="true"><path d="M6 10 Q66 -1 149 6" fill="none" stroke="#ff7050" stroke-width="5" stroke-linecap="round"/><path d="M4 13 Q48 3 109 10" fill="none" stroke="#ff7050" stroke-width="1.8"/></svg>`;
const star=`<svg width="49" height="49" viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 33C15 25 22 16 26 4L32 25L51 23L36 33L44 51L25 39L10 51L15 35L3 30L13 28"/><path d="M39 13L44 6M44 17L52 14"/></svg>`;
const mark=`<svg width="30" height="27" viewBox="0 0 32 28" fill="none" stroke="currentColor" stroke-width="3.35" stroke-linecap="round" aria-hidden="true"><path d="M3 15L11 23Q21 10 30 4"/></svg>`;
function rings(){
 return '<div class="rings" aria-hidden="true">'+('<i></i>'.repeat(10))+'</div>';
}
function paperHead(head='Сегодня'){
 return `${rings()}<div class="notebook-date"><h2>${head}${squiggle}</h2><div class="date-label">22 декабря<br><b>Вторник</b></div></div>`;
}
function paperLine(i){
  return `<div class="line-task ${s.completed[i]?'checked':''}">
   ${b('check:'+i,s.completed[i]?mark:'','paper-box',s.completed[i]?'Вернуть в план':'Отметить выполненной')}
   ${b('choose:'+i, safe(s.tasks[i]),'paper-task',s.tasks[i])}</div>`;
}
function paper(){
 return `${paperHead()}
  <div class="memo">
    <div class="tape"></div>
    <div class="paper-small"><span>${complete()?'Итог дня':'Главное дело'}</span>${b('edit',icon('Pencil',18),'paper-pencil','Изменить задачу')}</div>
    <div class="memo-title">${titleButton()}<span class="doodle">${star}</span></div>
    <div class="memo-buttons">${complete()?b('edit',icon('Plus',16)+' Новая задача','ink-btn'):
      b('start',playIcon()+label(),'ink-btn')+
      b('duration',`<span class="chrono">${clock()}</span> ${icon('ChevronDown',15)}`,'ink-timer','Настроить таймер')+
      b('finish',icon('Check',23),'paper-ready','Завершить задачу')}</div>
  </div>
  <div class="notebook-list"><div class="small-row"><span>План на день</span>${b('page:plan',progress()+icon('ArrowUpRight',16),'ink-count')}</div>
    ${s.tasks.map((_,i)=>paperLine(i)).join('')}
  </div>`;
}
// Each segment is a cut polygon in an unlit LCD cell.
const digitMap=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
const segments=[
 '5,1 28,1 31,4 27,8 7,8 3,4',
 '33,5 36,8 34,28 30,32 27,28 29,9',
 '30,34 34,38 32,58 28,62 25,58 27,38',
 '5,59 24,59 28,63 24,66 2,66 0,63',
 '3,34 6,38 5,57 1,61 -2,58 0,38',
 '2,6 5,5 8,9 6,29 3,32 0,28',
 '7,30 26,30 29,33 26,37 6,37 3,33'
];
function lcd(){
  return `<svg viewBox="-3 0 188 68" width="188" height="68" role="img" aria-label="${clock()}">${[...clock()].map((c,i)=>i===2?
   '<path fill="currentColor" d="M88 19h7v8h-7zM86 41h7v8h-7z"/>':
   `<g transform="translate(${[1,44,0,104,147][i]} 0)">${segments.map((points,j)=>`<polygon points="${points}" fill="currentColor" opacity="${digitMap[Number(c)].includes('abcdefg'[j])?1:.055}"/>`).join('')}</g>`).join('')}</svg>`;
}
function dialHead(){
  return `<div class="hardware-head"><div><i class="stripes"></i>Невидимка</div><i class="grill"></i></div>`;
}
function knob(){
  const ticks=Array.from({length:56},(_,i)=>`<i class="${i%5===0?'major':''}" style="--r:${-137.5+i*5}deg"></i>`).join('');
  return `<div class="jog">
    <span class="dial-ticks">${ticks}</span>
    <div class="rotor" tabindex="0" role="slider" aria-label="Длительность в минутах" aria-valuemin="5" aria-valuemax="60" aria-valuenow="${s.minutes}" style="--pos:${(s.minutes-5)*5-137.5}deg"><div class="knurl"><i></i></div></div>
    <span class="unit">МИН</span>
   </div>`;
}
function dial(){
 const row=`<div class="display-bar"><span>${complete()?'ГОТОВО':'ЗАДАЧА '+padded(s.current+1)+' / '+padded(s.tasks.length)}</span>
   ${b('edit',icon('Pencil',16),'lcd-pen','Изменить задачу')}</div>`;
 return `${dialHead()}
  <div class="case"><div class="lcd">
     ${row}${titleButton()}
     <div class="readout">
       ${b('duration',lcd(),'digits','Выбрать длительность')}
       <div class="lcd-detail"><span class="lcd-status">${complete()?'ИТОГ':s.until?'ФОКУС':s.seconds===s.minutes*60?'ТАЙМЕР':'ПАУЗА'}</span>
        <div class="bars">${s.completed.map(t=>`<i class="${t?'on':''}"></i>`).join('')}</div>
        <small>${done()} / ${s.tasks.length} ДЕЛ</small>
       </div>
     </div>
  </div></div>
  <div class="hardware-body">
   ${knob()}
   <div class="keypad">
    <div class="status-strip"><i></i> ${s.until?'Идёт отсчёт':'Фокус'}</div>
    <div class="pair">${b('skip:-1',icon('ChevronLeft',23),'key','Предыдущая задача')+b('skip:1',icon('ChevronRight',23),'key','Следующая задача')}</div>
    ${b('rewind',icon('RotateCcw',16)+' Сброс','key reset')}
   </div>
  </div>
  <div class="hard-actions">
    ${complete()?b('edit',icon('Plus',20)+' Новая задача','key orange'):b('start',playIcon()+ (s.until?'Пауза':s.seconds===s.minutes*60?'Старт':'Продолжить'),'key orange')}
    ${b(complete()?'page:journal':'finish',icon(complete()?'BookOpen':'Check',21)+(complete()?'Дневник':'Готово'),'key graphite')}
  </div>`;
}
function subPage(id){
 const title=page==='plan'?'План дня':'Дневник';
 const header= id==='paper'?paperHead(title):`${id==='orbit'?orbitHead():dialHead()}<div class="inner-title"><h2>${title}</h2><small>22 декабря</small></div>`;
 const tasks=s.tasks.map((t,i)=>`<div class="agenda-row ${s.completed[i]?'past':''} ${s.current===i?'here':''}">
   ${b('check:'+i,s.completed[i]?icon('Check',18):padded(i+1),'task-index',s.completed[i]?'Вернуть в план':'Завершить задачу')}
   ${b('choose:'+i,safe(t),'task-label')}
   ${b('edit:'+i,icon('Pencil',17),'task-edit','Изменить задачу')}
  </div>`).join('');
 const entries=s.history.map(h=>`<article class="entry"><small>${h.time || '09:15'}</small><h3>${safe(h.heading)}</h3><p>${safe(h.text)}</p></article>`).join('');
 return `${header}<div class="inner-scroll">${page==='plan'?`<div class="plan-head"><span>Выполнено</span><strong>${progress()}</strong></div><div class="track"><i style="width:${done()/s.tasks.length*100}%"></i></div>${tasks}${b(complete()?'edit':'page:focus',complete()?'Новая задача':'К текущей задаче'+icon('ArrowRight',17),'primary')}`:
 b('note',icon('Plus',18)+' Добавить запись','primary')+entries}</div>`;
}
function section(id){
  const body=page==='focus'?({orbit,paper,dial})[id]():subPage(id);
  return `<div class="face-wrap"><div class="face ${page==='focus'?'':'subpage'}">
    ${body}${tabs(id)}
  </div></div>`;
}
function listing(){
 const visible = small.matches ? (single||last) : single;
 document.body.dataset.show=visible||'all';
 $('.section-switch').innerHTML=pages.map(([k,n])=>b('page:'+k,n,'','',page===k)).join('');
 $('.picker').innerHTML=concepts.map(([id,i,name])=>b('see:'+id,`<span>${i}</span>${name}`,'','',visible===id)).join('');
 $('.actions [data-do="edit"]').innerHTML=icon('PenLine',17)+'Своя задача';
 $('.actions [data-do="clear"]').innerHTML=icon('RotateCcw',18);
}
function scale(){
 for(const box of all('.face-wrap')){
   if(!box.clientWidth)continue;
   $('.face',box).style.transform='scale('+(box.getBoundingClientRect().width/380)+')';
 }
}
function render(){
 listing();
 $('main').innerHTML=concepts.map(([id,i,name,desc])=>`<section class="sample ${id}" data-name="${id}" aria-label="${name}">
 ${b('see:'+(single===id?'all':id),`<span class="index">${i}</span><strong>${name}</strong><span class="descriptor">${desc}</span>${icon(single===id?'Minimize2':'Maximize2',16)}`,'guide')}
 ${section(id)}</section>`).join('');
 document.body.classList.toggle('timing',!!s.until);
 scale();
}
function toast(msg){
 const el=$('.toast');el.textContent=msg;el.classList.add('on');
 clearTimeout(timeout);timeout=setTimeout(()=>el.classList.remove('on'),2100);
}
function sheet(heading,content){
 modal.className=last;
 modal.innerHTML=`<div class="dialog-row"><h2 id="modal-title">${heading}</h2>${b('close',icon('X'),'close','Закрыть')}</div>${content}`;
 if(!modal.open)modal.showModal();
}
function editTask(i){
 const index=i<0?s.tasks.length-1:i;
 const value=i<0?'':s.tasks[index];
 sheet('Своя задача',`<form data-kind="edit" data-i="${index}"><label>На чём хочешь сосредоточиться?
 <textarea autofocus required maxlength="100" rows="3" placeholder="Например, выбрать подарок">${safe(value)}</textarea></label>
 <div class="samples">${['Подготовиться к встрече','Найти билеты','Разобрать шкаф'].map(item=>b('example:'+item,item)).join('')}</div>
 <p class="hint">Заголовок изменится сразу в трёх макетах.</p><button class="primary">Взять в фокус</button></form>`);
 $('textarea',modal).select();
}
function note(i){
 sheet(i<0?'Запись в дневник':'Завершить задачу',`<form data-kind="note" data-i="${i}"><label>${i<0?'Что хочется запомнить?':safe(s.tasks[i])}
  <textarea autofocus maxlength="480" ${i<0?'required':''} rows="4" placeholder="${i<0?'Напиши пару слов…':'Как всё прошло? Необязательно'}"></textarea></label>
  <button class="primary">${i<0?'Сохранить запись':'Готово'}</button></form>`);
}
function timePicker(){
 sheet('Время фокуса',`<form data-kind="time"><div class="quick">${[10,15,25,45,60].map(m=>b('set:'+m,m+' мин','','',s.minutes===m)).join('')}</div>
 <label>Длительность в минутах<input type="number" min="5" max="60" step="1" value="${s.minutes}" required></label><p class="hint">Новый отсчёт начнётся с выбранного времени.</p>
 <button class="primary">Применить</button></form>`);
}
function resetTime(m=s.minutes){
 s.minutes=m; s.seconds=m*60; s.until=0;
}
function choose(i){
 if(s.current!==i){
   if(!complete())s.paused[s.current]={minutes:s.minutes, seconds:s.seconds};
   const saved=s.paused[i];
   s.current=i;
   resetTime(saved?.minutes ?? 25);
   if(saved)s.seconds=saved.seconds;
 }
 page='focus';
}
function advance(dir){
 if(complete())return;
 for(let j=1;j<=s.tasks.length;j++){
   const i=(s.current+j*dir+s.tasks.length)%s.tasks.length;
   if(!s.completed[i]){if(s.current===i)toast('Осталась одна задача');else choose(i);return}
 }
}
function report(i,text){
 const time=new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
 s.history.unshift({heading:i<0?'Заметка':s.tasks[i],text:text||'Задача выполнена.',time});
 if(i>=0){
   s.completed[i]=true;
   s.paused[i]=null;
   if(i===s.current){
     const before=page;
     s.current=-1;resetTime(25);
     choose(s.completed.indexOf(false));
     page=before;
   }
 }
 toast(i<0?'Запись сохранена':'Готово. Результат в дневнике.');
}
function run(act,arg){
 const i=arg===undefined?s.current:Number(arg);
 if(act==='example'){const t=$('textarea',modal);t.value=arg;t.focus();return;}
 if(act==='set'){
   $('input',modal).value=arg;
   all('.quick button',modal).forEach(t=>t.setAttribute('aria-pressed',t.dataset.do==='set:'+arg));
   return;
 }
 if(modal.open)modal.close();
 switch(act){
  case 'close':return;
  case 'clear':s=seed();page='focus';toast('Пример дня восстановлен');break;
  case 'page':page=arg;break;
  case 'see':
    if(arg!=='all')last=arg;
    single=small.matches || arg==='all' ? '' : arg;
    break;
  case 'skip':advance(i);break;
  case 'edit':return editTask(i);
  case 'duration':return timePicker();
  case 'choose':
    if(s.completed[i]){sheet('Задача выполнена',`<p>${safe(s.tasks[i])}</p>${b('check:'+i,'Вернуть в план','primary')}`);return}
    choose(i);break;
  case 'check':
    if(!s.completed[i])return note(i);
    s.completed[i]=false;if(complete())choose(i);toast('Задача снова в плане');break;
  case 'note':return note(-1);
  case 'finish':return note(s.current);
  case 'rewind':resetTime();toast('Таймер сброшен');break;
  case 'start':if(s.until){s.until=0;}else{s.until=Date.now()+s.seconds*1000}break;
  default:return;
 }
 render();
}
modal.addEventListener('submit',event=>{
 event.preventDefault();
 const form=event.target;
 const i=Number(form.dataset.i);
 if(form.dataset.kind==='time')resetTime(Number($('input',form).value));
 else {
   const t=$('textarea',form), text=t.value.trim().replace(/\s+/g,' ');
   if(t.required&&!text){t.value='';t.reportValidity();return}
   if(form.dataset.kind==='edit'){
     const changed=s.tasks[i]!==text;s.tasks[i]=text;s.completed[i]=false;choose(i);if(changed)resetTime();toast('Задача изменена во всех вариантах');
   } else report(i,text);
 }
 modal.close();render();
});
document.addEventListener('click',event=>{
 if(event.target===modal){
   const r=modal.getBoundingClientRect();
   if(event.clientX<r.left||event.clientY<r.top||event.clientX>r.right||event.clientY>r.bottom)modal.close();
   return;
 }
 const button=event.target.closest('[data-do]'); if(!button)return;
 const sample=button.closest('.sample');
 if(sample)last=sample.dataset.name;
 const name=button.dataset.do;
 run(...name.split(':'));
 if(event.detail===0&&!modal.open)$( (sample?'.'+last+' ':'')+'[data-do="'+CSS.escape(name)+'"]')?.focus({preventScroll:true});
});
function refreshTime(){
 all('.chrono').forEach(el=>el.textContent=clock());
 all('.digits').forEach(el=>el.innerHTML=lcd());
}
let drag=null;
function turn(event){
 const el=drag.el,rect=el.getBoundingClientRect();
 const x=event.clientX-(rect.left+rect.width/2),y=event.clientY-(rect.top+rect.height/2);
 if(Math.hypot(x,y)<rect.width*.13)return;
 const deg=Math.atan2(x,-y)*180/Math.PI;
 if(Math.abs(deg)>153&&drag.moved)return;
 const m=Math.max(5,Math.min(60,Math.round((deg+137.5)/5)+5));
 drag.moved=true;el.style.setProperty('--pos',((m-5)*5-137.5)+'deg');
 el.setAttribute('aria-valuenow',m);resetTime(m);refreshTime();
}
document.addEventListener('pointerdown',e=>{
 const el=e.target.closest('.rotor');if(!el||!e.isPrimary||e.button!==0)return;
 last='dial';drag={el,id:e.pointerId,moved:false};
 el.setPointerCapture(e.pointerId);turn(e);
});
document.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)turn(e)});
function release(e){
 if(!drag||drag.id!==e.pointerId)return;
 const moved=drag.moved;drag=null;
 if(!moved)timePicker();else render();
}
document.addEventListener('pointerup',release);
document.addEventListener('pointercancel',e=>{if(drag?.id===e.pointerId){drag=null;render();}});
document.addEventListener('keydown',e=>{
 if(!e.target.matches('.rotor'))return;
 const k=e.key;
 if(k==='Enter'||k===' '){e.preventDefault();last='dial';timePicker();return;}
 if(!['ArrowRight','ArrowUp','ArrowLeft','ArrowDown','Home','End'].includes(k))return;
 e.preventDefault();
 const delta=k==='ArrowRight'||k==='ArrowUp'?1:-1;
 resetTime(k==='Home'?5:k==='End'?60:Math.max(5,Math.min(60,s.minutes+delta)));
 render();$('.rotor').focus({preventScroll:true});
});
setInterval(()=>{
 if(s.until===0)return;
 const remaining=Math.max(0,Math.ceil((s.until-Date.now())/1000));
 if(remaining===s.seconds)return;
 s.seconds=remaining;refreshTime();
 if(!remaining){resetTime();render();toast('Время вышло. Запиши результат.')}
},250);
$('.actions button').title='Изменить задачу во всех макетах';
document.documentElement.style.setProperty('--sky','url("'+artwork.sky+'")');
document.documentElement.style.setProperty('--paper','url("'+artwork.paper+'")');
window.addEventListener('resize',()=>{listing();scale()});
render();
})();
