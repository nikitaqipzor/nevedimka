const editionArt=(()=>{
 const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
 const svg=(w,h,s)=>'<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 '+w+' '+h+'">'+s+'</svg>';
 const g=(x,y,a,k,s)=>'<g transform="translate('+x+' '+y+') rotate('+a+') scale('+k+')">'+s+'</g>';
 const path=(d,c,w=0)=>'<path d="'+d+'" '+(w?'fill="none" stroke="'+c+'" stroke-width="'+w+'"':'fill="'+c+'"')+'/>';
 const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
 function flower(n){
   const colors=['#be2920','#f45433','#ef3726','#de3424','#f55e43','#f63520'];
   return repeat(6,i=>g(0,0,i*60+(i%2)*9+n,1-(i%3)*.09,
     path('M0 3C-14 0 -49 -27 -43 -50Q-40 -57 -37 -55Q-34 -63 -27 -61Q-22 -69 -17 -65Q-13 -70 -3 -67Q5 -72 10 -65Q18 -70 21 -61Q30 -61 32 -55Q43 -54 40 -44C39 -26 21 -5 0 3',colors[i])+
     repeat(31,j=>{let x=j*2.4-36;return path('M0 0Q'+(x*.8-4)+' -24 '+x+' '+(-45-(j*7)%14+Math.abs(x)*.23),'#76101c44',j%3?.52:1.1)})+
     path('M0 2L-16 -11L-11 -10L-9 -15L-5 -13L0 -20L4 -13L12 -15L9 -11L17 -11Z','#481c24aa')))+
     repeat(38,i=>g(0,0,i*360/38,1,path('M0 0l-2 -'+(14+i%5),'#281822',.95)+dot(-2,-14-i%5,1.45,'#251d21')))+
     dot(0,0,10,'#222726')+dot(0,0,7,'#a9a66a')+repeat(13,i=>g(0,0,i*360/13,1,path('M0 0V-7','#3c4327',1.1)));
 }
 const leaf=path('M0 0Q-3 -16 -21 -18L-9 -20L-28 -36L-10 -32L-23 -50L-7 -43L-13 -64L-4 -57L0 -84L7 -58L11 -65L7 -43L19 -48L8 -28L21 -30L6 -15L12 -16Z','#596e43')+
 path('M0 4V-78M0 -13L-15 -28M0 -28L12 -44M0 -36L-14 -49','#b0b579',.8);
 const plant=svg(240,310,
 path('M92 322Q188 220 140 86M113 302Q205 235 197 169M122 276Q146 232 54 132M126 260Q50 220 47 184','#485b32',2.6)+
 path('M52 142C25 102 15 168 44 159C51 158 28 134 30 146M195 168Q206 145 219 184','#515e2f',2)+
 g(123,281,-67,.83,leaf)+g(143,246,41,.88,leaf)+g(139,236,-15,.6,leaf)+g(114,299,58,.92,leaf)+g(76,221,-48,.59,leaf)+g(151,187,23,.57,leaf)+
 g(218,183,164,.95,path('M0 0C-16 -6 -13 -35 1 -36Q17 -33 11 -11Z','#838e49')+path('M0 0Q12 -22 1 -36','#34462d',1.7))+
 g(139,91,12,1.27,'<g class="bloom">'+flower(7)+'</g>')+
 g(54,135,-32,.68,'<g class="bloom younger">'+flower(20)+'</g>'));
 const blue='#173780',ice='#f4f4e7',red='#e63524';
 const stamp=svg(146,170,
 path('M0 0H146V170H0Z','#76b4db')+dot(100,49,25,'#ffe58e')+
 repeat(8,i=>path('M0 '+(36+i*4)+'h146','#d4e7d8',.55))+
 path('M0 92L29 45L43 55L68 23L109 93L119 66L146 89V170H0Z',ice)+
 path('M0 102L27 52L12 94L33 69L30 90L66 31L58 66L70 55L68 79L77 64L100 102L115 81L143 102V170H0Z','#3965a3')+
 repeat(9,i=>path('M'+(10+i*8)+' 100l24 -39','#efefdf',.6))+
 path('M0 93L29 108L53 102L68 109L98 105L146 82V170H0Z',blue)+
 repeat(14,i=>g(i*11,113-(i*5%18),0,.45+i%4*.15,path('M0 0L-8 0L-4 -7H-7L-3 -13H-5L0 -27L6 -12H3L8 -6H4L9 0Z',blue)))+
 path('M0 82L146 24M0 85L146 27',blue,1.7)+
 '<g class="gondola">'+path('M94 47V66M89 50L99 46',blue,3)+path('M79 65H108L113 92L81 96Z',red)+path('M82 68H105L108 81L84 83Z',ice)+path('M94 66V84M80 64H108',blue,2)+'</g>'+
 '<g fill="'+ice+'" font-family="Onest" font-weight="800"><text x="7" y="25" font-size="22">24</text><text x="8" y="133" font-size="12" letter-spacing="1">НЕВИДИМКА</text><text x="9" y="154" font-size="10" letter-spacing="3">ПОЧТА</text></g>');
 const mark=svg(144,86,repeat(4,i=>path('M4 '+(26+i*9)+'q17 -10 37 -4t45 -1',red,1.6))+dot(101,43,41,red)+dot(101,43,39,'var(--paper)')+
 repeat(2,i=>'<circle cx="101" cy="43" r="'+(35-i*13)+'" fill="none" stroke="'+red+'" stroke-width="1.3"/>')+
 '<g fill="'+red+'" text-anchor="middle" font-family="monospace" font-weight="bold"><text x="101" y="19" font-size="8">✦ 24 ✦</text><text x="101" y="48" font-size="14">22.12</text><text x="101" y="74" font-size="8">АВИА</text></g>');
 const plane=svg(70,58,path('M1 25L69 2L48 55L31 37L19 52L21 35Z',red)+path('M21 34L64 6L30 38L18 52Z',blue)+path('M20 35L64 6L21 38Z',ice));
 const record='<div class="vinyl"><div class="label"><b>НВ</b><span>33 ⅓</span></div></div>';
 const player='<div class="deck">'+record+'<div class="arm"><b></b><i></i></div></div>';
 const groove=svg(350,92,repeat(76,i=>{const h=6+Math.round((Math.cos(i*.38)+1.3)*14+(i*17)%29);return path('M'+(3+i*4.58)+' '+(46-h/2)+'v'+h,i<21?'#ff7547':'#777771',2.7)}));
 return {plant,stamp,mark,plane,player,record,groove};
})();
