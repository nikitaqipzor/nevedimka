(() => {
 const style=document.body.className;
 const q=s=>document.querySelector(s);
 q('[data-place="today"]').addEventListener('click',()=>{
   if(q('.evening.active'))go(0);
 });
 document.querySelectorAll('.cover,.mount').forEach(el=>el.classList.add('hero'));
 for(const id of ['journal','studio','more']){
   const pad=q('#'+id+' .pad');
   const head=document.createElement('div');head.className='hero short';
   head.append(pad.querySelector('.stamp'),pad.querySelector('h1'));pad.before(head);
 }
 document.querySelectorAll('.hero canvas,.mount>svg').forEach(el=>el.remove());
 const hero=[q('.morning .hero'),q('#path .hero'),q('#journal .hero'),q('#studio .hero'),q('#more .hero'),q('.evening .hero')];
 for(const [i,el] of hero.entries()){
   if(style==='north')sky(el,i);
   else el.insertAdjacentHTML('beforeend',style==='ink'?cat(i):printMark(i));
 }
 q('.focus canvas').remove();
 if(style==='north')sky(q('.focus'),0);
 if(style==='ink')q('.focus .scale').insertAdjacentHTML('afterend',cat(0));
 if(style==='poster')q('.focus .scale').insertAdjacentHTML('afterend',printMark(0));
 const lead=document.createElement('div');lead.className='lead';
 const body=q('.morning .body');
 body.prepend(lead);lead.append(body.querySelector('.line'),$('task'),$('start'));
 const milestone=q('.milestones');
 const progress=document.createElement('div');progress.className='steps';progress.innerHTML='<b></b><b></b><b></b>';
 milestone.before(progress);
 const entry=q('.entry');
 const picture=entry.querySelector('img');
 if(style==='poster'){
  q('#path .pad .tag').remove();
  q('#path .hero').append(q('#path .pad h2'));
  entry.prepend(picture);
  q('#journal .pad').append(q('.twins:not(.shortcuts)'));
  const grid=document.createElement('div');grid.className='editGrid';
  q('#studio .pad').prepend(grid);
  grid.append(q('#studio .frame'),q('.networks'));
  $('more').querySelectorAll('.link').forEach((el,i)=>el.dataset.n=String(i+1).padStart(2,'0'));
 }else if(style==='north'){
  $('task').after(q('.lead .line'));
  entry.prepend(picture);
  const m=q('#more .pad');m.classList.add('glass');
  q('#path .pad').classList.add('glass');
  q('.lead').after(q('.shortcuts'));
 }else{
  entry.prepend(picture);
  for(const node of document.querySelectorAll('#more .link')){
   node.querySelector('i').classList.add('sticker');
  }
 }
})();
