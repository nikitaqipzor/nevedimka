const northScenes=[];
function sky(el,index){
 const view=document.createElement('canvas');
 view.className='land';
 el.prepend(view);
 const draw=createNorthScene(view,index);
 if(draw)northScenes.push({draw,el,view,focus:el.classList.contains('focus')});
}
