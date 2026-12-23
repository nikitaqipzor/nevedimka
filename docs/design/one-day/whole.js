(() => {
 const sections=[['today','Сегодня','Sun'],['path','Путь','Compass'],['journal','Дневник','NotebookPen'],['studio','Студия','Clapperboard'],['more','Ещё','Ellipsis']];
 const tools={
  coach:['MessageCircle','Наставник','Пример вопроса по текущей задаче'],
  skills:['Compass','Карта навыков','Планирование · 6 занятий\nСамоорганизация · 4 занятия\nОтдых · 3 занятия'],
  contract:['FileText','Договор с собой','После семи вечера я закрываю рабочие чаты и оставляю время для близких.'],
  profile:['ScanLine','Карта личности','Мне важно · свободное время\nСильная сторона · любопытство\nМне помогает · прогулка без телефона'],
  stage:['Flag','Планировать неделю','Выделить время на отдых до того, как календарь заполнят встречи.'],
  story:['History','Моя история','В начале месяца на прогулки оставалось десять минут. Теперь трижды в неделю я возвращаюсь домой пешком.'],
  idea:['Lightbulb','Инкубатор идей','Запишите мысль и добавьте её в план одним нажатием.'],
  capsule:['CalendarDays','Капсулы времени','Письмо себе через месяц · 22 января\n\nВ пути. В приложении можно оставить себе письмо, фото или видео к выбранной дате.'],
  group:['MessageCircle','Совместное развитие','Закрытая комната «Вечерние прогулки»\n3 участника · общая цель на неделю.'],
  stats:['ChartSpline','Аналитика','План за неделю · 8 из 12 дел\nФокус · 2 часа 15 минут\nСамочувствие · 4 из 5'],
  settings:['Settings2','Настройки','Часовой пояс · Москва\nУтро · 09:00\nВечер · 20:00'],
  video:['SquarePlay','Видео и обложки','Выбор файла, обложка, проверка площадок и подтверждение. В макете доступен только пример с фото.'],
  history:['History','История публикаций','Вчера · Вечер у реки\nTelegram, Instagram и Threads\n\nВ приложении здесь видны результаты по каждой площадке.'],
  x:['ArrowUpRight','X вручную','Подготовьте подпись и сохраните её для ручной публикации.']
 };
 const info=$('info'),main=document.querySelector('main'),entries=$('entries');
 const photo=document.querySelector('.entry img').src,other=$('picture').src;
 const button=(name,fn,parent=info)=>{
   const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=fn;
   parent.append(b);return b;
 };
 const text=(el,s,parent=info)=>{
   const p=document.createElement(el);p.textContent=s;parent.append(p);return p;
 };
 function show(id){
   main.hidden=id!=='today';
   for(const article of document.querySelectorAll('article'))article.hidden=article.id!==id;
   for(const b of $('dock').children){
    if(b.dataset.place===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
   }
   window.scrollTo(0,0);
 }
 for(const [key,label,symbol] of sections){
   const b=button('',()=>{if(key==='today'&&!main.hidden)go(0);show(key)},$('dock'));
   b.dataset.place=key;b.innerHTML=icon(symbol)+'<span>'+label+'</span>';
 }
 function sheet(title,description){
   info.replaceChildren();
   const head=text('div','');head.className='line';text('h3',title,head);
   const x=button('',()=>info.close(),head);x.setAttribute('aria-label','Закрыть');x.innerHTML=icon('X');
   text('small','Демонстрация · без отправки данных');
   if(description)text('p',description);
   info.showModal();
 }
 const action=(label,fn)=>{button(label,fn).className='primary'};
 function compose(title,placeholder,cta,onSave,limit=280){
   sheet(title);
   const field=text('textarea','');field.placeholder=placeholder;field.maxLength=limit;
   field.setAttribute('aria-label',title);
   action(cta,()=>{
    const value=field.value.trim();
    if(!value){field.focus();return}
    info.close();onSave(value);
   });
   field.focus();
 }
 function open(key){
   if(key==='idea')return compose('Инкубатор идей','Какая мысль пришла в голову?','Добавить в план',v=>{
      more.push(item(v));render();go(0);show('today');
   },96);
   const [,name,desc]=tools[key];sheet(name,desc);
   if(key==='coach'){
     text('p','«'+task.name+'». Какой первый шаг можно сделать за пять минут?');
     action('Перейти к задаче',()=>{info.close();go(0);show('today')});
   }
   if(key==='stage'){
     text('p','Сегодня · '+task.name);
     action('Открыть сегодня',()=>{info.close();go(0);show('today')});
   }
   if(key==='x'){
     const field=text('textarea',$('copy').value);field.setAttribute('aria-label','Подпись для X');
     action('Выделить подпись',()=>{field.focus();field.select()});
   }
 }
 for(const list of document.querySelectorAll('[data-links]'))for(const id of list.dataset.links.split(',')){
   const [ico,name]=tools[id],b=button('',()=>open(id),list);
   b.className='link';b.dataset.help=id;
   b.innerHTML='<i>'+icon(ico)+'</i>'+name+'<i>'+icon('ChevronRight')+'</i>';
 }
 document.querySelectorAll('[data-help]:not(.link)').forEach(b=>b.onclick=()=>open(b.dataset.help));
 function send(value,source){
   $('copy').value=value;
   $('picture').src=source||other;
   $('picture').hidden=!source;
   $('change').lastChild.textContent=source?'Сменить фото':'Добавить фото';
   show('studio');
 }
 const original=$('original');
 document.querySelector('[data-send]').onclick=()=>send(original.textContent,photo);
 function entry(title,body){
   const el=document.createElement('div');el.className='entry';
   text('small',$('date').textContent,el);text('h3',title,el);text('p',body,el);
   button('В студию →',()=>send(body),el);
   entries.prepend(el);return el;
 }
 $('write').onclick=()=>compose('Новая запись','Что хочется запомнить?','Сохранить в дневнике',v=>entry('Запись дня',v));
 const shortcuts=document.createElement('div');
 shortcuts.className='twins shortcuts';
 $('skip').after(shortcuts);
 button('',()=>open('idea'),shortcuts).innerHTML=icon('Lightbulb')+'Идея';
 button('',()=>{show('journal');$('write').click()},shortcuts).innerHTML=icon('NotebookPen')+'Запись';
 const reports=new WeakMap();
 $('report').addEventListener('submit',()=>{
   if(!task.saved)return;
   reports.get(task)?.remove();
   reports.set(task,entry(task.name+' · '+task.pct+'%',task.note));
 });
 $('change').onclick=()=>{
   const pic=$('picture');
   if(pic.hidden)pic.hidden=false;
   else pic.src=pic.src===photo?other:photo;
   $('change').lastChild.textContent='Сменить фото';
 };
 const receivers=()=>Array.from(document.querySelectorAll('.networks [aria-pressed=true]'),el=>el.textContent);
 for(const b of document.querySelectorAll('.networks button'))b.onclick=()=>{
    b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true'?'true':'false');
    $('preview').disabled=!receivers().length;
 };
 $('preview').onclick=()=>{
   const list=receivers(),missing=$('picture').hidden&&list.includes('Instagram');
   sheet('Предпросмотр',list.join(' · '));
   if(!$('picture').hidden)info.append(Object.assign(document.createElement('img'),{src:$('picture').src,alt:'Фотография'}));
   text('p',$('copy').value);
   if(missing)text('p','Для Instagram добавьте фото или снимите выбор площадки.');
   action('Вернуться в студию',()=>info.close());
 };
 show(sections.find(([key])=>location.hash==='#'+key)?.[0]||'today');
})();
