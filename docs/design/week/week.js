(() => {
'use strict';
const $ = (s,root=document) => root.querySelector(s);
const $$ = (s,root=document) => [...root.querySelectorAll(s)];
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon = (name,size=20,solid=false) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${solid?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;
const designs=[
  {id:'air', name:'Воздух', mark:'Одна задача за раз'},
  {id:'beat', name:'Ритм', mark:'Время и концентрация'},
  {id:'film', name:'Кадр', mark:'День через объектив'}
];
const tabs = [
  ['today','Сегодня','Sun'],['path','Путь','Compass'],['journal','Дневник','NotebookPen'],
  ['studio','Студия','Clapperboard'],['more','Ещё','Ellipsis']
];
const shots = [
  ['tracks','Вечер на трамвайных путях'],['tram','Красный трамвай'],
  ['roofs','Крыши на закате'],['river','Огни у реки']
];
const plan = [
 ['09:00','Разобрать почту'],['11:00','Составить план на неделю'],
 ['16:00','Заказать продукты'],['20:00','Подвести итог дня']
];
const days=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const networks = ['Telegram','Instagram','Threads'];
const sample=()=>({
  done:[true,false,false,false], duration:25, remaining:1500, end:0, cover:0,
  caption:'Вечер в Лиссабоне. Последний трамвай уходит за поворот, а свет ещё держится на крышах.',
  selected:[true,true,false],notes:[],idea:''
});
const preferred = designs.find(d=>d.id===location.hash.slice(1))?.id;
let state=sample(), page='today', chosen=preferred || 'all', last=preferred || 'air', toastTimeout, previousPage='today';
const active = ()=>state.done.findIndex(x=>!x);
const total = ()=>state.done.filter(Boolean).length;
const narrow = matchMedia('(max-width: 1039px)');
const dialog=$('dialog');
const photo=(i,cls='')=>`<img class="${cls}" src="assets/${shots[i][0]}.jpg" alt="${shots[i][1]}">`;
const btn=(act,body,cls='',a11y='',extra='')=>`<button type="button" data-act="${act}" class="${cls}" ${a11y?'aria-label="'+esc(a11y)+'"':''} ${extra}>${body}</button>`;
const fmt=t=>[Math.floor(t/60),t%60].map(n=>String(n).padStart(2,'0')).join(':');
const running=()=>!!state.end;
const status = ()=>running()?'Пауза':state.remaining<state.duration*60&&state.remaining>0?'Продолжить':'Начать фокус';
const actionIcon=()=>icon(running()?'Pause':'Play',15,true);
const daysCount=()=>`<span class="progress-word">День 24 <span>из 180</span></span>`;
function logo(id){
 if (id==='air') return `<span class="air-mark">${Array.from({length:8},(_,i)=>`<i style="--i:${i}"></i>`).join('')}</span>`;
 return id==='beat'?icon('AudioLines',25):icon('Aperture',25);
}
function top(id, label='Невидимка'){
 return `<div class="apphead"><div class="brand">${logo(id)}${label}</div>${id==='beat'?btn('page:path',daysCount()+icon('ChevronRight',15),'head-day'):btn('page:path',icon('CalendarDays',20),'cal','Открыть календарь')}</div>`;
}
function week(){
 return `<div class="week">${days.map((d,i)=>btn('date:'+i,`<small>${d}</small><b>${14+i}</b><i></i>`,i===2?'now':i<2?'past':'',`${14+i} декабря`)).join('')}</div>`;
}
function mainTitle(){
 return ['Разобрать<br>почту','Составить план<br>на неделю','Заказать<br>продукты','Подвести<br>итог дня'][active()] || 'План выполнен';
}
function startButton(id){
 if(active()<0)return btn('note','Записать итог '+icon('ArrowRight',17),'focus-cta');
 const minutes = running()||state.remaining!==state.duration*60 ? `<span class="clock">${fmt(state.remaining)}</span>` : state.duration+' мин';
 return btn('focus',actionIcon()+`<strong>${status()}</strong>`+(id==='beat'?'':`<span class="mins">${minutes}</span>`),'focus-cta');
}
function list(id){
 return `<div class="tasks">${plan.map(([time,title],i)=>{
 const done=state.done[i], now=i===active();
 const check=`<span class="tick">${done?icon('Check',14):''}</span>`;
 return btn('task:'+i,
    (id==='beat'?`<time>${time}</time><span class="node"></span>`:'')+
    `<span class="task-copy">${id!=='beat'?check:''}<span>${title}</span>
    ${id==='beat'?check:`<time>${time}</time>`}</span>`,
    'task'+(done?' done':'')+(now?' current':''),title+(done?', выполнено':', открыть'));
 }).join('')}</div>`;
}
function planBox(id){
 return `<div class="plan-box"><div class="subhead"><h3>${id==='beat'?'Расписание':'План на день'}</h3>
 <span class="counter">${total()} из 4</span></div>${list(id)}</div>`;
}
function air(){
 return `<div class="air-pad">${top('air')}<div class="day-row"><h2>Сегодня</h2><span>16 декабря</span></div>${week()}
 <div class="air-hero"><img class="iris" src="${art.iris}" alt=""><div class="tag">${icon('Focus',15)} ${active()<0?'Итог дня':'В фокусе'}</div>
 <h2>${mainTitle()}</h2>${startButton('air')}</div>
 ${planBox('air')}</div>`;
}
function beat(){
 return `<div class="beat-pad">${top('beat')}
 <div class="soundstage">
   <div class="b-label"><i></i><span>${active()<0?'День завершён':running()?'Фокус запущен':'Время фокуса'}</span></div>
   ${btn('duration',`<span class="clock">${fmt(state.remaining)}</span>`,'bigtime','Изменить длительность фокуса')}
   <div class="sound"><img src="${art.wave}" alt=""></div>
   <h2>${active()===-1?'План выполнен':plan[active()][1]}</h2>
   <div class="player">${btn('duration',icon('SlidersHorizontal',19),'mini-control','Длительность фокуса')+startButton('beat')+btn('rewind',icon('RotateCcw',19),'mini-control','Сбросить таймер')}</div>
 </div>${planBox('beat')}</div>`;
}
function frames(){
 return `<div class="frames">${shots.map((s,i)=>btn('cover:'+i,photo(i)+(state.cover===i?`<span class="selected-check">${icon('Check',13)}</span>`:''),'frame',s[1],`aria-pressed="${state.cover===i}"`)).join('')}</div>`;
}
function film(){
 return `<div class="film-hero">
   ${photo(state.cover,'hero-image')}
   ${top('film')}
   <div class="viewfinder">
    <div class="overline"><i></i> 16 декабря <em></em> День 24</div>
    <h2>${mainTitle()}</h2>
    <div class="film-controller">${startButton('film')+btn('next',icon('ArrowRight',20),'cal','Следующий кадр')}</div>
   </div>
 </div>
 <div class="contact">
  <div class="subhead"><h3>Кадры дня</h3>${btn('page:studio','В студию '+icon('ArrowUpRight',16),'to-studio')}</div>
  ${frames()}
  ${btn('plan',`<span class="diag">${icon('ListChecks',21)}</span><span class="plan-label">План на день</span><span class="counter">${total()} из 4</span>${icon('ChevronRight',19)}`,'open-plan')}
 </div>`;
}
function story(id){
 const newNotes=state.notes.map(note=>`<article class="note"><small>${note.label}</small><h3>${esc(note.heading)}</h3><p>${esc(note.text)}</p></article>`).join('');
 const journalDate = `<div class="day-row"><h2>Дневник</h2>${btn('note',icon('Plus',22),'add','Добавить запись')}</div>`;
 const content=`<article class="note feature-note">
   ${photo(0,'journal-cover')}
   <div class="note-details"><small>16 декабря · 09:24</small><h3>Свет на рельсах</h3>
   <p>Оставил четыре кадра. В первом трамвай уже скрылся за поворотом, а на рельсах ещё видно солнце.</p>
   ${btn('draft:0','В студию '+icon('ArrowUpRight',15),'to-studio')}</div>
 </article>`;
 return `<div class="inner diary">${top(id)}${journalDate}
 ${id==='air'?week():''}
 <div class="entries">${newNotes}${content}
 <article class="note"><small>15 декабря · 20:45</small><h3>Поймать звук города</h3><p>На вечерней прогулке услышал, как звонок трамвая отражается от домов.</p></article>
 </div></div>`;
}
function destinations(){
 return `<div class="channels">${networks.map((n,i)=>btn('net:'+i,(state.selected[i]?icon('Check',15):icon(['Send','Instagram','AtSign'][i],15))+n,'channel','',`aria-pressed="${state.selected[i]}"`)).join('')}</div>`;
}
function studio(id){
 const title=`<div class="day-row"><h2>Студия</h2><span class="draft-tag">Черновик</span></div>`;
 const field=`<label class="caption">Подпись<textarea class="post" maxlength="500" rows="${id==='film'?5:3}">${esc(state.caption)}</textarea></label>`;
 const shot=`<div class="stage">${photo(state.cover)}${btn('next',icon('ChevronRight',20),'next','Следующий кадр')}<small>${state.cover+1} / 4</small></div>`;
 const actions=`${btn('preview','Предпросмотр '+icon('ArrowRight',18),'focus-cta','',!state.selected.some(Boolean)?'disabled':'')}
 <p class="note-safe">Макет · публикация отключена</p>`;
 const sendTo=`<h3>Где опубликовать</h3>${destinations()}`;
 let content=shot+field+sendTo;
 if (id==='beat') content=`<div class="monitor">${photo(state.cover,'monitor-shot')}
   <div class="monitor-info">${icon('ScanLine',15)} Кадр 0${state.cover+1} / 04</div>
   ${frames()}</div>${sendTo}${field}`;
 if (id==='film') content=`<div class="postcard">${shot}${field}</div>
   <div class="net-list"><h3>Где опубликовать</h3>${networks.map((n,i)=>btn('net:'+i,icon(['Send','Instagram','AtSign'][i],19)+n+'<i></i>','network','',`aria-pressed="${state.selected[i]}"`)).join('')}</div>`;
 return `<div class="inner studio">${top(id)}${title}${content}${actions}</div>`;
}
function path(id){
 return `<div class="inner path">${top(id)}
 <div class="day-row"><h2>Мой путь</h2></div>
 <div class="goal">
 <small>День 24 из 180</small>
 <h3>Освободить вечера для себя и близких</h3>
 <div class="progress"><i></i></div></div>
 <div class="subhead"><h3>Эта неделя</h3>${icon('CalendarRange',20)}</div>${week()}
 <div class="subhead"><h3>План на день</h3><span class="counter">${total()} из 4</span></div>
 ${list(id)}</div>`;
}
function phone(id){
 const body = page==='journal'?story(id):page==='path'?path(id):page==='studio'?studio(id):({air,beat,film})[id]();
 return `<div class="screen">${body}</div>
 <nav class="bar" aria-label="Разделы">${tabs.map(([key,name,svg])=>btn(key==='more'?key:'page:'+key,icon(svg,21)+`<span>${name}</span>`,'','','aria-pressed="'+(page===key)+'"')).join('')}</nav>`;
}
function stamp(){
 const pick = narrow.matches && chosen==='all'?last:chosen;
 document.body.dataset.picked=pick;
 document.body.classList.toggle('running',running());
 $('.pages').innerHTML=tabs.filter(a=>['today','journal','studio'].includes(a[0])).map(([key,name])=>btn('page:'+key,name,'','','aria-pressed="'+(page===key)+'"')).join('');
 $('.mobile-choices').innerHTML=designs.map(({id,name},i)=>btn('expand:'+id,`<b>0${i+1}</b> ${name}`,'','','aria-pressed="'+(pick===id)+'"')).join('');
 $('.undo').innerHTML=icon('RotateCcw',16)+'<span>Сбросить</span>';
 $('.undo').setAttribute('aria-label','Сбросить макет');
 $('.all').hidden=chosen==='all';
}
function render(){
 const positions = $$('.screen').map(s=>s.scrollTop);
 stamp();
 $('main').innerHTML=designs.map(({id,name,mark},i)=>`<section class="variant ${id}" data-id="${id}" aria-label="${name}">
   ${btn('expand:'+(chosen===id?'all':id),`<span class="choice-id">0${i+1}</span><strong>${name}</strong><span class="desc">${mark}</span>${icon(chosen===id?'Minimize2':'Maximize2',16)}`,'choice')}
   <div class="device">${phone(id)}</div>
 </section>`).join('');
 if(previousPage===page)$$('.screen').forEach((el,i)=>el.scrollTop=positions[i]||0);
 previousPage=page;
}
function say(message){
 const toast=$('.toast');toast.textContent=message;toast.classList.add('on');
 clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>toast.classList.remove('on'),2200);
}
function modal(title,html){
 dialog.className=last;
 dialog.innerHTML=`<div class="subhead"><h2 id="sheet-title">${title}</h2>${btn('close',icon('X',20),'close','Закрыть')}</div>${html}`;
 if(!dialog.open)dialog.showModal();
}
function editor(i=-1,idea=false){
 const label=idea?'Новая идея':i<0?'Новая запись':'Результат';
 const title=i<0?'Что хочется запомнить?':plan[i][1];
 modal(label,`<form id="save" data-i="${i}" data-kind="${idea?'idea':'note'}"><label class="caption">${title}<textarea required autofocus maxlength="600" rows="4" placeholder="${i<0?'Запиши мысль…':'Что удалось сделать?'}">${idea?esc(state.idea):''}</textarea></label><button class="focus-cta" type="submit">${i>=0?'Завершить задачу':'Сохранить'}</button></form>`);
}
function zero(){state.end=0;state.remaining=state.duration*60}
function act(action,raw) {
 const i=Number(raw);
 if(dialog.open && !['task','more','preview','note','idea','duration'].includes(action))dialog.close();
 switch(action){
 case 'reset': state=sample();page='today';previousPage='';say('Исходный день восстановлен'); break;
 case 'page': page=raw;break;
 case 'expand': chosen=raw;if(chosen!=='all')last=chosen;break;
 case 'cover':state.cover=i;break;
 case 'next':state.cover=(state.cover+1)%shots.length;break;
 case 'draft': state.cover=i;page='studio';state.caption='В первом кадре трамвай уже скрылся за поворотом, а на рельсах ещё видно солнце.';break;
 case 'net':state.selected[i]=!state.selected[i];break;
 case 'rewind':zero();break;
 case 'focus':
   if(running())state.end=0;
   else { if(!state.remaining)zero();state.end=Date.now()+state.remaining*1000; }
   break;
 case 'duration':return modal('Время фокуса',`<p>Выбери длительность новой сессии. Текущий отсчёт сбросится.</p><div class="lengths">${[15,25,45].map(t=>btn('length:'+t,t+' мин','channel','','aria-pressed="'+(state.duration===t)+'"')).join('')}</div>`);
 case 'length':state.duration=i;zero();break;
 case 'plan':return modal('План на день',list('air'));
 case 'date':
   if(i===2){page='today';break;}
   if(i<2)return modal((14+i)+' декабря',`<h3>${i?'Поймать звук города':'Найти маршрут'}</h3><p>${i?'Записал шум улицы и звонок трамвая.':'Выбрал маршрут для прогулки вдоль трамвайной линии.'}</p>${btn('page:journal','Дневник '+icon('ArrowRight',18),'focus-cta')}`);
   return modal((14+i)+' декабря',`<p>Этот день ещё впереди. Можно записать идею для следующей съёмки.</p>${btn('idea','Записать идею','focus-cta')}`);
 case 'task':
   if(state.done[i])return modal('Задача выполнена',`<p>${plan[i][1]}</p>${btn('undo:'+i,'Вернуть в план','focus-cta')}`);
   return editor(i);
 case 'undo':state.done[i]=false;zero();break;
 case 'more':return modal('Ещё',`<div class="menu">${[['idea','Lightbulb','Идеи'],['duration','Timer','Время фокуса'],['note','NotebookPen','Записать итог дня'],['page:path','Compass','Мой путь'],['about','Layers3','О макете']].map(([a,s,t])=>btn(a,icon(s)+t+icon('ChevronRight',17))).join('')}</div>`);
 case 'about':return modal('Макет «'+designs.find(d=>d.id===last).name+'»','<p>Три вида одного дня. Изменения видны во всех вариантах и исчезают при перезагрузке страницы. Подключений к аккаунтам нет.</p><p>В этом варианте студия вынесена в нижнее меню. Для пилота без GPT здесь показаны только ручные действия.</p>');
 case 'note':return editor();
 case 'idea':return editor(-1,true);
 case 'preview':return modal('Предпросмотр',`<div class="preview">${photo(state.cover)}<p>${esc(state.caption)}</p><strong>${networks.filter((_,j)=>state.selected[j]).join(' · ')}</strong></div><p>Это макет. Ничего не отправлено.</p>${btn('close','Вернуться к черновику','focus-cta')}`);
 case 'close':return;
 default:return;
 }
 render();
}
document.addEventListener('click',e=>{
 if(e.target===dialog){ const r=dialog.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)dialog.close();return;}
 const b=e.target.closest('[data-act]'); if(!b)return;
 const parent=b.closest('.variant');if(parent)last=parent.dataset.id;
 const key=b.dataset.act;
 const wasKey=e.detail===0;
 act(...key.split(':'));
 if(wasKey&&!dialog.open) (parent?$('.'+last+' [data-act="'+key+'"]'):$('[data-act="'+key+'"]'))?.focus({preventScroll:true});
});
document.addEventListener('input',e=>{
 if(e.target.matches('.post')){
   state.caption=e.target.value;
   $$('.post').forEach(t=>{if(t!==e.target)t.value=state.caption});
 }
});
dialog.addEventListener('submit',e=>{
 e.preventDefault();
 const t=$('textarea',e.target), text=t.value.trim(), i=Number(e.target.dataset.i);
 if(!text){t.value='';t.reportValidity();return}
 if(e.target.dataset.kind==='idea'){state.idea=text;say('Идея сохранена в макете');}
 else {
   if(i>=0){if(active()===i)zero();state.done[i]=true;}
   state.notes.unshift({heading:i>=0?plan[i][1]:'Запись дня',label:'16 декабря · '+(i>=0?plan[i][0]:'Сегодня'),text});
   say(i>=0?'Задача выполнена · отчёт в дневнике':'Запись добавлена в дневник');
 }
 dialog.close();render();
});
setInterval(()=>{
 if(!running())return;
 state.remaining=Math.max(0,Math.ceil((state.end-Date.now())/1000));
 $$('.clock').forEach(c=>c.textContent=fmt(state.remaining));
 if(state.remaining===0){zero();render();say('Время вышло. Можно записать результат.');}
},250);
narrow.addEventListener('change',stamp);
render();

})();
