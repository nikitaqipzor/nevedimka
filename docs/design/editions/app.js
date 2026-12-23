(()=>{
 const q=s=>document.querySelector(s),all=s=>document.querySelectorAll(s);
 const put=(el,html)=>el.insertAdjacentHTML('beforeend',html);
 const before=(el,html)=>el.insertAdjacentHTML('beforebegin',html);
 const block=(name,html)=>'<div class="'+name+'" aria-hidden="true">'+html+'</div>';
 const {plant,stamp,mark,plane,player,record,groove}=editionArt;
 const mode=document.body.className;
 all('canvas,.mount>svg,.stamp>i,.brand i').forEach(el=>el.remove());
 q('.cover').prepend(q('.cover h1'));
 const cover=q('.cover'),lead=document.createElement('div');
 lead.className='lead';
 q('.morning .body').prepend(lead);
 lead.append(q('.morning .body>.line'),$('task'),$('start'));
 q('.morning .body').append($('skip'));
 q('.shortcuts').firstChild.lastChild.textContent='Идея';
 q('#original').textContent='Пошёл в обход, вдоль воды. К тому времени, как зажглись фонари, уже никуда не спешил.';
 q('#copy').value='Люблю, когда на крышах ещё светло, а внизу уже зажигаются фонари.';
 const modeArt=mode==='side'?player:mode==='flora'?plant:stamp;
 const scene=block('scene',modeArt);
 before($('working'),scene);
 put(q('.evening .cover'),scene);
 put(q('#more h1'),block('mini',mode==='side'?record:mode==='flora'?plant:plane));
 put(q('.mount'),block('map',mode==='side'?groove:mode==='flora'?plant:plane));
 q('#journal .stamp').textContent='Личные записи';
 q('#studio .stamp').textContent='Черновик';
 q('#more .stamp').textContent='Инструменты';
 const brand=q('.brand');
 if(mode==='side'){
   brand.insertAdjacentHTML('afterbegin','<em>НВ</em>');
   put(cover,'<button id="turn" aria-label="Начать фокус">'+player+'</button>');
   before($('start'),'<div class="track">01</div>');
   q('.lead').append($('start'));
   $('turn').onclick=()=>$('start').click();
   q('#journal .entry img').insertAdjacentHTML('afterend',block('sleeve',record));
   before($('picture'),block('meter',groove));
   const motor=()=>{
     document.body.classList.toggle('on',task.since!==null);
     $('turn').setAttribute('aria-label',$('start').textContent);
   };
   new MutationObserver(motor).observe($('start'),{childList:true});motor();
 }else if(mode==='flora'){
   brand.insertAdjacentHTML('afterbegin','<em>✳</em>');
   put(cover,scene);
   const counter=document.createElement('small');counter.id='count';
   q('.below h3').after(counter);
   const grow=()=>{
     const n=more.filter(it=>it.done).length;
     counter.textContent=n+' из '+more.length;
     cover.classList.toggle('full',!!n&&n===more.length);
     cover.classList.toggle('bud',!n);
   };
   new MutationObserver(grow).observe($('list'),{childList:true});grow();
   q('.morning .body').prepend(cover);cover.append(lead);
   q('#journal .entry img').insertAdjacentHTML('afterend',block('sprig',plant));
   before($('picture'),block('sprig',plant));
 }else{
   brand.insertAdjacentHTML('afterbegin','<em>'+plane+'</em>');
   put(cover,'<button id="letter" aria-label="Написать письмо себе">'+block('stampArt',stamp)+block('postmark',mark)+'</button>');
   put(cover,'<button id="sendLetter">Письмо себе ↗</button>');
   let message;
   $('sendLetter').onclick=$('letter').onclick=()=>{
     const info=$('info');
     info.innerHTML='<form><div class="line"><h3>Письмо себе</h3><button type="button" aria-label="Закрыть">'+icon('X')+'</button></div><label>Прочитать завтра<textarea maxlength="360" required placeholder="Что важно не забыть?"></textarea></label><button class="primary">Запечатать письмо</button></form>';
     const field=q('#info textarea');
     field.value=message?.body||'';
     q('#info button').onclick=()=>info.close();
     q('#info form').onsubmit=e=>{
       e.preventDefault();if(!field.value.trim())return;
       message={day,body:field.value.trim()};info.close();cover.classList.add('sent');
       $('sendLetter').textContent='Запечатано ✓';
     };
     info.showModal();field.focus();
   };
   $('next').addEventListener('click',()=>{
     if(!message||message.day>=day)return;
     window.addJournalEntry('Письмо из вчера',message.body);
     cover.classList.remove('sent');$('sendLetter').textContent='Письмо себе ↗';message=null;
     if(!q('dialog[open]'))q('[data-place=journal]').click();
   });
   before($('picture'),block('captionPlane',plane));
   put(q('#journal .entry'),block('seal',mark));
 }
 const dock=$('dock');
 window.addEventListener('message',event=>{
   if(event.source!==parent||parent===window)return;
   const {tab,action}=event.data||{};
   if(action==='focus'){$('start').click();q('[data-place=today]').click();go(1);return}
   if(action==='report'){pause();go(2);if(q('main').hidden)q('[data-place=today]').click();return}
   const button=Array.from(dock.children).find(b=>b.dataset.place===tab);
   if(button){q('dialog[open]')?.close();button.click();if(tab==='today')go(0)}
 });
})();
