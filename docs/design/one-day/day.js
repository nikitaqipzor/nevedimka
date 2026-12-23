const $=id=>document.getElementById(id);
const icon=name=>'<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+symbols[name]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
document.querySelector('.scale').innerHTML='<b></b>'.repeat(31);
let day=0, adding=false;
const item=(name,done=false)=>({name,done,ms:0,since:null,pct:0,note:'',next:'',saved:false});
let task=item('Составить план на неделю');
let more=[item('Разобрать почту',true),item('Погулять в парке')];
Object.assign(task,{example:true,pct:75,note:'Выбрал три главных дела. Осталось сверить даты.',next:'Сверить даты в календаре'});
function go(i){
 document.querySelectorAll('section').forEach((el,n)=>el.classList.toggle('active',i===n));
 document.querySelectorAll('nav button').forEach((el,n)=>{
   el.classList.toggle('on',n===i);el.setAttribute('aria-pressed',String(n===i));
 });
 if(matchMedia('(max-width:975px)').matches)window.scrollTo(0,0);
}
function elapsed(){return task.ms+(task.since===null?0:Date.now()-task.since)}
function tick(){
 const t=Math.floor(elapsed()/1000),pad=n=>String(n).padStart(2,'0');
 $('time').textContent=(t>=3600?Math.floor(t/3600)+':':'')+pad(Math.floor(t/60)%60)+':'+pad(t%60);
 $('time').classList.toggle('long',t>=3600);
 document.querySelectorAll('.scale b').forEach((el,i)=>el.classList.toggle('now',i===(t+15)%31));
}
function refresh(){
 const active=task.since!==null;
 $('start').classList.toggle('running',active);
 $('status').textContent=active?'В фокусе':task.ms?'На паузе':'Фокус';
 $('pause').innerHTML=icon(active?'Pause':'Play')+(active?'Пауза':task.ms?'Продолжить':'Начать');
 $('start').innerHTML=icon(active?'Timer':'Play')+(active?'Вернуться в фокус':task.ms?'Продолжить фокус':'Начать фокус');
 tick();
}
function pause(){
 task.ms=elapsed();task.since=null;refresh();
}
function start(){
 task.fromYesterday=false;$('primaryLabel').textContent='Главное дело';
 if(task.since===null)task.since=Date.now();
 refresh();go(1);
}
function report(){
 $('saved').hidden=!task.saved;$('report').hidden=task.saved;
 $('savedTitle').textContent=task.name+' · '+task.pct+'%';
 $('savedText').textContent=task.note;
 $('nextText').textContent=task.next||'Выбрать дело утром';
}
function render(){
 for(const id of ['task','working','resultTitle'])$(id).textContent=task.name;
 const stamp=new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long'}).format(new Date(2026,11,22+day));
 $('date').textContent=$('evenDate').textContent=stamp[0].toUpperCase()+stamp.slice(1);
 $('primaryLabel').textContent=day&&task.fromYesterday?'Предложение со вчера':'Главное дело';
 $('result').setCustomValidity('');
 $('percent').value=task.pct;$('pct').textContent=task.pct+'%';
 $('result').value=task.note;$('tomorrow').value=task.next;
 $('list').replaceChildren();
 more.forEach((m,i)=>{
   const row=document.createElement('div'),check=document.createElement('button'),pick=document.createElement('button');
   row.className='row'+(m.done?' done':'');
   check.innerHTML=icon(m.done?'CircleCheck':'Circle');
   check.setAttribute('aria-label',(m.done?'Вернуть в план · ':'Отметить выполненным · ')+m.name);
   check.onclick=()=>{m.done=!m.done;render()};
   pick.append(document.createTextNode(m.name));
   if(!m.done)pick.insertAdjacentHTML('beforeend',icon('ChevronRight'));
   pick.disabled=m.done;
   pick.title='Сделать главным делом';
   pick.onclick=()=>{
     pause();more[i]=task;task=m;render();go(0);
   };
   row.append(check,pick);$('list').append(row);
 });
 refresh();report();
}
$('start').onclick=start;
$('pause').onclick=()=>task.since===null?start():pause();
$('stop').onclick=()=>{pause();go(2);if(!task.saved)$('result').focus()};
$('back').onclick=()=>go(0);
$('skip').onclick=()=>go(2);
$('percent').oninput=()=>{$('pct').textContent=$('percent').value+'%';task.pct=+$('percent').value;task.example=false};
$('result').oninput=()=>{task.note=$('result').value;task.example=false;$('result').setCustomValidity('')};
$('tomorrow').oninput=()=>{task.next=$('tomorrow').value;task.example=false};
$('report').onsubmit=e=>{
 e.preventDefault();
 if(!task.note.trim()){$('result').setCustomValidity('Добавьте результат');$('result').reportValidity();return}
 pause();task.next=task.next.trim();task.saved=true;report();go(2);
};
$('revise').onclick=()=>{task.saved=false;report();$('result').focus()};
$('next').onclick=()=>{
 pause();day++;
 const suggested=task.next;
 task=item(suggested||'Выбрать главное дело');task.fromYesterday=!!suggested;
 more=[];render();go(0);
 if(!suggested)edit(false,true);
};
function edit(add,blank=false){
 adding=add;$('heading').textContent=add?'Добавить задачу':'Главное дело';
 $('name').value=blank||add?'':task.name;
 $('name').setCustomValidity('');document.querySelector('dialog').showModal();$('name').select();
}
$('add').onclick=()=>edit(true);
$('edit').onclick=$('task').onclick=()=>edit(false);
$('cancel').onclick=()=>document.querySelector('dialog').close();
$('name').oninput=()=>$('name').setCustomValidity('');
$('editor').onsubmit=e=>{
 e.preventDefault();const v=$('name').value.trim().replace(/\s+/g,' ');
 if(!v){$('name').setCustomValidity('Введите задачу');$('name').reportValidity();return}
 if(adding)more.push(item(v));
 else if(task.name!==v){
   if(task.example)Object.assign(task,{pct:0,note:'',next:'',example:false,saved:false});
   task.name=v;task.fromYesterday=false;
 }
 document.querySelector('dialog').close();render();go(0);
};
document.querySelectorAll('nav button').forEach(el=>el.onclick=()=>go(+el.dataset.id));
$('reset')?.addEventListener('click',()=>location.reload());
setInterval(tick,500);
render();go(0);
