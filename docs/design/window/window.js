(() => {
 const q=s=>document.querySelector(s);
 const put=(el,html)=>el.insertAdjacentHTML('beforeend',html);
 const print=html=>'<div class="print">'+html+'</div>';
 q('.brand').innerHTML=prints.mark+'невидимка';
 q('.morning canvas').remove();
 q('.evening canvas').remove();
 q('.focus canvas').remove();
 const cover=q('.morning .cover');
 put(cover,'<button id="window">'+prints.home+'<span>Запомнить момент</span></button>');
 put(q('.evening .cover'),print(prints.sill));
 q('.focus .bar').after(Object.assign(document.createElement('div'),{className:'print',innerHTML:prints.sill}));
 q('.mount>svg').remove();
 put(q('.mount'),print(prints.street));
 q('#more h1').insertAdjacentHTML('afterend',print(prints.sill));
 q('#journal .stamp').textContent='Для себя';
 q('#studio .stamp').textContent='Черновик';
 q('#more .stamp').textContent='Указатель';
 q('#path .stamp').textContent='День 24 из 90';
 q('#original').textContent='На том берегу кто-то разучивал вальс. Пока я шёл по мосту, у него наконец получилось.';
 $('copy').value='Люблю эти пять минут, когда солнце ещё на крышах, а внизу уже горят фонари.';
 q('#journal .entry img').insertAdjacentHTML('afterend','<div class="inknote">по дороге домой</div>');
 q('#list').before(Object.assign(document.createElement('div'),{id:'empty',textContent:'Пока только главное.'}));
 $('edit').before($('primaryLabel'));
 q('.morning .tag').remove();
 const group=document.createElement('div');
 group.className='lead';
 $('task').before(group);
 group.append($('task'),$('start'));
 $('start').insertAdjacentHTML('afterend','<span class="play-label">Фокус</span>');
 q('#list').after(q('.shortcuts'));
 const sheet=document.createElement('dialog');
 sheet.setAttribute('aria-labelledby','momentTitle');
 sheet.innerHTML='<form id="remember"><div class="line"><h3 id="momentTitle">Момент дня</h3><button type="button" aria-label="Закрыть" id="shut">'+icon('X')+'</button></div>'+
 print(prints.sill)+'<label>Что хочется запомнить?<textarea required id="moment" maxlength="180" rows="3" placeholder="Сегодня по дороге домой…"></textarea></label>'+
 '<button class="primary">Сохранить в дневнике</button></form>';
 document.body.append(sheet);
 const moments=new Map();
 const showMoment=()=>{
   const saved=moments.has(day);
   $('window').classList.toggle('lit',saved);
   q('#window span').textContent=saved?'Момент в дневнике':'Запомнить момент';
 };
 $('next').addEventListener('click',showMoment);
 $('window').onclick=()=>{
   $('moment').value=moments.get(day)?.querySelector('p').textContent||'';
   $('moment').setCustomValidity('');
   sheet.showModal();$('moment').focus();
 };
 $('shut').onclick=()=>sheet.close();
 $('moment').oninput=()=>$('moment').setCustomValidity('');
 $('remember').onsubmit=e=>{
   e.preventDefault();
   const value=$('moment').value.trim();
   if(!value){$('moment').setCustomValidity('Добавьте пару слов');$('moment').reportValidity();return}
   const old=moments.get(day);
   const note=window.addJournalEntry('Момент дня',value);
   note.classList.add('memory');
   old?.replaceWith(note);
   moments.set(day,note);
   sheet.close();showMoment();
   q('[data-place=journal]').click();
 };
 // Fine monochrome tooth, generated locally at device resolution.
 const tile=document.createElement('canvas');
 tile.width=tile.height=192;
 const ctx=tile.getContext('2d'),bits=ctx.createImageData(192,192);
 let seed=17;
 for(let i=0;i<bits.data.length;i+=4){
   seed=seed*16807%2147483647;
   bits.data.fill(seed%256,i,i+3);bits.data[i+3]=255;
 }
 ctx.putImageData(bits,0,0);
 document.body.style.setProperty('--tooth','url('+tile.toDataURL()+')');
})();
